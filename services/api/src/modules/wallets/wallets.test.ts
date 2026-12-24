import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import {
  type CanActivate,
  type ExecutionContext,
  type INestApplication,
  Module,
} from "@nestjs/common";
import { APP_GUARD, HttpAdapterHost, NestFactory } from "@nestjs/core";
import {
  buildUsdcTrustlineTransaction,
  getNetworkConfig,
  StellarError,
  type StellarTransaction,
} from "@stellaros/stellar";
import { paths, WalletResourceSchema, WalletSchema } from "@stellaros/types";
import type { Request } from "express";
import type * as StellarLib from "@stellaros/stellar";
import type { Firestore } from "firebase-admin/firestore";
import { Logger as PinoLogger, LoggerModule } from "nestjs-pino";
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import type {
  AuthUser,
  BusinessContext,
} from "../../common/auth/auth-context.js";
import { AllExceptionsFilter } from "../../common/filters/all-exceptions.filter.js";
import { requestIdMiddleware } from "../../common/middleware/request-id.middleware.js";
import { ZodValidationPipe } from "../../common/pipes/zod-validation.pipe.js";
import type { AppConfig } from "../../config/env.js";
import { loggerOptions } from "../../config/logger.config.js";
import { AuditService } from "../audit/audit.service.js";
import { FIRESTORE } from "../firebase/firebase.tokens.js";
import { KmsService } from "../gcp/kms.service.js";
import { SigningService } from "./signing.service.js";
import { StellarNetworkService } from "./stellar-network.service.js";
import { WalletsController } from "./wallets.controller.js";
import { WalletsService } from "./wallets.service.js";

// Every keypair the API generates, captured in every form a leak could take.
const generated = vi.hoisted(
  () => [] as { secret: string; seed: Uint8Array }[],
);
vi.mock("@stellaros/stellar", async (importOriginal) => {
  const actual = await importOriginal<typeof StellarLib>();
  return {
    ...actual,
    createKeypair: () => {
      const keypair = actual.createKeypair();
      generated.push({
        secret: keypair.secret(),
        seed: Uint8Array.from(keypair.rawSecretKey()),
      });
      return keypair;
    },
  };
});

/** The strings that would mean a secret leaked: the S… key and the raw seed encoded. */
function secretForms(): string[] {
  return generated.flatMap(({ secret, seed }) => {
    const bytes = Buffer.from(seed);
    return [
      secret,
      bytes.toString("hex"),
      bytes.toString("base64"),
      bytes.toString("base64url"),
      // A seed split across lines or JSON arrays still starts like this.
      secret.slice(0, 20),
    ];
  });
}

function expectNoSecret(text: string): void {
  for (const form of secretForms()) expect(text).not.toContain(form);
}

// ---- Fakes --------------------------------------------------------------------------

/** In-memory Firestore: documents by path, transactions applied on success only. */
function fakeFirestore() {
  const docs = new Map<string, Record<string, unknown>>();
  const snapshot = (path: string) => ({
    id: path.split("/").at(-1) ?? "",
    exists: docs.has(path),
    data: () => docs.get(path),
  });
  const children = (path: string) => ({
    docs: [...docs.keys()]
      .filter(
        (key) =>
          key.startsWith(`${path}/`) &&
          !key.slice(path.length + 1).includes("/"),
      )
      .map(snapshot),
  });
  const ref = (path: string) => ({
    path,
    id: path.split("/").at(-1) ?? "",
    get: () => Promise.resolve(snapshot(path)),
    create: (data: Record<string, unknown>) => {
      if (docs.has(path)) return Promise.reject(new Error(`exists: ${path}`));
      docs.set(path, data);
      return Promise.resolve();
    },
    update: (data: Record<string, unknown>) => {
      docs.set(path, { ...docs.get(path), ...data });
      return Promise.resolve();
    },
  });
  let autoId = 0;
  const collection = (path: string) => ({
    path,
    isCollection: true,
    doc: (id?: string) => ref(`${path}/${id ?? `auto${String(++autoId)}`}`),
    get: () => Promise.resolve(children(path)),
  });
  const db = {
    doc: ref,
    collection,
    runTransaction: async <T>(
      callback: (transaction: unknown) => Promise<T>,
    ): Promise<T> => {
      const writes: (() => void)[] = [];
      const transaction = {
        get: (target: { path: string; isCollection?: boolean }) =>
          Promise.resolve(
            target.isCollection === true
              ? children(target.path)
              : snapshot(target.path),
          ),
        create: (target: { path: string }, data: Record<string, unknown>) => {
          if (docs.has(target.path)) throw new Error(`exists: ${target.path}`);
          writes.push(() => docs.set(target.path, data));
        },
        update: (target: { path: string }, data: Record<string, unknown>) => {
          writes.push(() =>
            docs.set(target.path, { ...docs.get(target.path), ...data }),
          );
        },
      };
      const result = await callback(transaction);
      for (const write of writes) write();
      return result;
    },
  };
  return { db: db as unknown as Firestore, docs };
}

/** Stands in for Cloud KMS: AES-256-GCM under a key that never leaves this object. */
class FakeKms {
  private readonly masterKey = randomBytes(32);
  failDecrypt = false;

  keyPath(): string {
    return "projects/demo/locations/us-central1/keyRings/stellaros/cryptoKeys/stellar-signing";
  }

  encrypt(_key: string, plaintext: Uint8Array, aad?: string): Promise<Buffer> {
    const iv = randomBytes(12);
    const cipher = createCipheriv("aes-256-gcm", this.masterKey, iv);
    cipher.setAAD(Buffer.from(aad ?? ""));
    const body = Buffer.concat([cipher.update(plaintext), cipher.final()]);
    return Promise.resolve(Buffer.concat([iv, cipher.getAuthTag(), body]));
  }

  decrypt(_key: string, ciphertext: Uint8Array, aad?: string): Promise<Buffer> {
    if (this.failDecrypt) return Promise.reject(new Error("PERMISSION_DENIED"));
    const bytes = Buffer.from(ciphertext);
    const decipher = createDecipheriv(
      "aes-256-gcm",
      this.masterKey,
      bytes.subarray(0, 12),
    );
    decipher.setAAD(Buffer.from(aad ?? ""));
    decipher.setAuthTag(bytes.subarray(12, 28));
    return Promise.resolve(
      Buffer.concat([decipher.update(bytes.subarray(28)), decipher.final()]),
    );
  }
}

/** Stands in for Horizon, Friendbot and RPC. */
class FakeStellar {
  readonly config = getNetworkConfig("testnet");
  readonly funded = new Set<string>();
  readonly trusted = new Set<string>();
  readonly submitted: StellarTransaction[] = [];
  failSubmit = false;

  accountState(publicKey: string) {
    return Promise.resolve(
      this.funded.has(publicKey)
        ? {
            exists: true as const,
            hasUsdcTrustline: this.trusted.has(publicKey),
          }
        : { exists: false as const },
    );
  }

  fund(publicKey: string): Promise<void> {
    this.funded.add(publicKey);
    return Promise.resolve();
  }

  buildUsdcTrustline(publicKey: string): Promise<StellarTransaction> {
    let sequence = 100n;
    const source = {
      accountId: () => publicKey,
      sequenceNumber: () => sequence.toString(),
      incrementSequenceNumber: () => {
        sequence += 1n;
      },
    };
    return Promise.resolve(buildUsdcTrustlineTransaction(source, this.config));
  }

  submit(transaction: StellarTransaction): Promise<string> {
    this.submitted.push(transaction);
    if (this.failSubmit) {
      // What a real rejection carries: result codes and XDR, echoed into the log line.
      throw new StellarError(
        "SUBMISSION_FAILED",
        "Transaction rejected: txBadSeq",
        {
          resultXdr: transaction.toXdr(),
        },
      );
    }
    this.trusted.add(transaction.source);
    return Promise.resolve("a".repeat(64));
  }
}

const OWNER: AuthUser = {
  uid: "uOwner123" as AuthUser["uid"],
  email: "ada@studio.example",
  emailVerified: true,
  name: "Ada",
  picture: null,
  claims: { biz: {} },
  authTime: new Date(),
  signInProvider: "password",
};
const BUSINESS = { id: "biz_1", role: "owner" } as BusinessContext;

/** Plays FirebaseAuthGuard + BusinessGuard: the owner of biz_1 is signed in. */
class SignedInOwner implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<Request>();
    request.user = OWNER;
    request.business = BUSINESS;
    return true;
  }
}

// ---- HTTP: the secret never leaves the process --------------------------------------

describe("wallets API never exposes a managed wallet's secret", () => {
  let app: INestApplication;
  let baseUrl: string;
  let store: ReturnType<typeof fakeFirestore>;
  let kms: FakeKms;
  let stellar: FakeStellar;
  const logLines: string[] = [];
  const consoleLines: string[] = [];
  const responses: string[] = [];

  beforeAll(async () => {
    store = fakeFirestore();
    kms = new FakeKms();
    stellar = new FakeStellar();
    const config = { LOG_LEVEL: "trace", GCP_PROJECT_ID: "demo" } as AppConfig;
    const { pinoHttp } = loggerOptions(config);

    @Module({
      imports: [
        LoggerModule.forRoot({
          pinoHttp: [
            pinoHttp as object,
            { write: (line: string) => void logLines.push(line) },
          ],
        }),
      ],
      controllers: [WalletsController],
      providers: [
        WalletsService,
        SigningService,
        AuditService,
        { provide: FIRESTORE, useValue: store.db },
        { provide: KmsService, useValue: kms },
        { provide: StellarNetworkService, useValue: stellar },
        { provide: APP_GUARD, useClass: SignedInOwner },
      ],
    })
    class TestModule {}

    for (const method of ["log", "info", "warn", "error", "debug"] as const) {
      vi.spyOn(console, method).mockImplementation((...args: unknown[]) => {
        consoleLines.push(args.map(String).join(" "));
      });
    }
    app = await NestFactory.create(TestModule, { bufferLogs: true });
    app.useLogger(app.get(PinoLogger));
    app.use(requestIdMiddleware);
    app.useGlobalPipes(new ZodValidationPipe());
    app.useGlobalFilters(new AllExceptionsFilter(app.get(HttpAdapterHost)));
    await app.listen(0, "127.0.0.1");
    const address = (app.getHttpServer() as Server).address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${String(address.port)}`;
  });

  afterAll(async () => {
    await app.close();
    vi.restoreAllMocks();
  });

  async function call(method: "GET" | "POST", path: string, body?: unknown) {
    const response = await fetch(`${baseUrl}${path}`, {
      method,
      headers: { "Content-Type": "application/json", "X-Business-Id": "biz_1" },
      body: body === undefined ? null : JSON.stringify(body),
    });
    const text = await response.text();
    responses.push(text);
    return { status: response.status, text, json: JSON.parse(text) as unknown };
  }

  it("creates a funded, USDC-ready managed wallet and returns public data only", async () => {
    const { status, json } = await call("POST", "/v1/wallets", {
      label: "Main",
    });
    expect(status).toBe(201);
    const wallet = WalletResourceSchema.parse(json);
    expect(wallet).toMatchObject({
      type: "custodial",
      status: "active",
      label: "Main",
    });
    expect(wallet.trustlines).toEqual([
      expect.objectContaining({ assetCode: "USDC", status: "active" }),
    ]);
    // Exactly the public schema: nothing like ciphertext or wrappedDataKey slips in.
    expect(Object.keys(json as object).sort()).toEqual(
      ["id", ...Object.keys(WalletSchema.shape)].sort(),
    );

    expect(generated).toHaveLength(1);
    expect(stellar.funded.has(wallet.publicKey)).toBe(true);
    // The trustline was signed by the generated key, through the signing service.
    expect(stellar.submitted.at(-1)?.signatures).toHaveLength(1);

    // Only ciphertext is stored, bound to this wallet and business.
    const secretDoc = store.docs.get(paths.walletSecret(wallet.id));
    expect(secretDoc).toMatchObject({
      businessId: "biz_1",
      walletId: wallet.id,
      algorithm: "AES-256-GCM",
    });
    expectNoSecret(JSON.stringify([...store.docs.values()]));
  });

  it("lists wallets without key material", async () => {
    const { status, text } = await call("GET", "/v1/wallets");
    expect(status).toBe(200);
    expect(text).not.toMatch(/ciphertext|wrappedDataKey|authTag|"iv"/);
  });

  it("refuses a second managed wallet", async () => {
    const { status, json } = await call("POST", "/v1/wallets", {});
    expect(status).toBe(409);
    expect(json).toMatchObject({ error: { code: "WALLET_LIMIT_REACHED" } });
  });

  it("logs a failed provisioning without the secret, and the retry finishes it", async () => {
    // A fresh business, so a new key is generated, then signing succeeds but submit fails.
    BUSINESS.id = "biz_2" as BusinessContext["id"];
    stellar.failSubmit = true;
    const failed = await call("POST", "/v1/wallets", {});
    expect(failed.status).toBe(502);
    expect(failed.json).toMatchObject({
      error: { code: "WALLET_PROVISIONING_FAILED" },
    });
    expect(logLines.join("\n")).toContain("Managed wallet provisioning failed");

    stellar.failSubmit = false;
    const retried = await call("POST", "/v1/wallets", {});
    expect(retried.status).toBe(201);
    expect(WalletResourceSchema.parse(retried.json).status).toBe("active");
    expect(generated).toHaveLength(2); // the retry reused the stored key
  });

  it("logs a KMS failure without the secret or the cause's details", async () => {
    BUSINESS.id = "biz_3" as BusinessContext["id"];
    kms.failDecrypt = true;
    const failed = await call("POST", "/v1/wallets", {});
    kms.failDecrypt = false;
    expect(failed.status).toBe(502);
    expect(logLines.join("\n")).toContain(
      "Signing with a managed wallet failed",
    );
  });

  it("rejects bad input without echoing anything secret", async () => {
    BUSINESS.id = "biz_1" as BusinessContext["id"];
    const { status } = await call("POST", "/v1/wallets", {
      label: "",
      extra: true,
    });
    expect(status).toBe(400);
  });

  it("no response, log line or console output contains any form of a generated secret", () => {
    // The capture works: request logs and the failure logs above are in it.
    expect(logLines.length).toBeGreaterThan(5);
    expect(responses.length).toBeGreaterThan(5);
    expect(generated.length).toBeGreaterThanOrEqual(3);
    expectNoSecret(responses.join("\n"));
    expectNoSecret(logLines.join("\n"));
    expectNoSecret(consoleLines.join("\n"));
  });
});

// ---- Signing service ----------------------------------------------------------------

describe("SigningService", () => {
  let store: ReturnType<typeof fakeFirestore>;
  let kms: FakeKms;
  let stellar: FakeStellar;
  let wallets: WalletsService;
  let signing: SigningService;

  beforeEach(() => {
    store = fakeFirestore();
    kms = new FakeKms();
    stellar = new FakeStellar();
    signing = new SigningService(store.db, kms as unknown as KmsService);
    wallets = new WalletsService(
      store.db,
      kms as unknown as KmsService,
      signing,
      stellar as unknown as StellarNetworkService,
      new AuditService(store.db),
    );
  });
  afterEach(() => {
    BUSINESS.id = "biz_1" as BusinessContext["id"];
  });

  async function managedWallet() {
    return wallets.createManaged(BUSINESS, OWNER, "Main", null);
  }

  it("signs with the stored key", async () => {
    const wallet = await managedWallet();
    const transaction = await stellar.buildUsdcTrustline(wallet.publicKey);
    await signing.sign("biz_1", wallet.id, transaction);
    expect(transaction.signatures).toHaveLength(1);
  });

  it("refuses another business's wallet", async () => {
    const wallet = await managedWallet();
    const transaction = await stellar.buildUsdcTrustline(wallet.publicKey);
    await expect(
      signing.sign("biz_other", wallet.id, transaction),
    ).rejects.toThrow("No managed key for this wallet");
    expect(transaction.signatures).toHaveLength(0);
  });

  it("refuses a secret moved to another wallet id (bound by the envelope context)", async () => {
    const wallet = await managedWallet();
    const moved = {
      ...store.docs.get(paths.walletSecret(wallet.id)),
      walletId: "wal_copy",
    };
    store.docs.set(paths.walletSecret("wal_copy"), moved);
    const transaction = await stellar.buildUsdcTrustline(wallet.publicKey);
    await expect(
      signing.sign("biz_1", "wal_copy", transaction),
    ).rejects.toThrow("Signing failed");
  });

  it("fails closed with a generic error when the ciphertext was tampered with", async () => {
    const wallet = await managedWallet();
    const path = paths.walletSecret(wallet.id);
    const record = store.docs.get(path) as { ciphertext: string };
    const bytes = Buffer.from(record.ciphertext, "base64");
    bytes[0] = (bytes[0] ?? 0) ^ 0xff;
    store.docs.set(path, { ...record, ciphertext: bytes.toString("base64") });
    const transaction = await stellar.buildUsdcTrustline(wallet.publicKey);
    const error = await signing
      .sign("biz_1", wallet.id, transaction)
      .catch((caught: unknown) => caught);
    expect(error).toEqual(new Error("Signing failed"));
    expect((error as Error).cause).toBeUndefined();
  });
});

// ---- Connected wallets --------------------------------------------------------------

describe("connected wallets", () => {
  let store: ReturnType<typeof fakeFirestore>;
  let stellar: FakeStellar;
  let wallets: WalletsService;

  beforeEach(() => {
    store = fakeFirestore();
    stellar = new FakeStellar();
    const kms = new FakeKms() as unknown as KmsService;
    wallets = new WalletsService(
      store.db,
      kms,
      new SigningService(store.db, kms),
      stellar as unknown as StellarNetworkService,
      new AuditService(store.db),
    );
  });

  /** What Freighter does: signs the challenge XDR with the user's key. */
  async function signedChallenge(
    signer: { seed: Uint8Array },
    publicKey: string,
  ) {
    const stellarLib =
      await vi.importActual<typeof StellarLib>("@stellaros/stellar");
    const { challengeXdr } = await wallets.createChallenge(BUSINESS, OWNER, {
      publicKey,
    });
    const transaction = stellarLib.parseTransaction(
      challengeXdr,
      stellar.config,
    );
    stellarLib.signWithSeed(transaction, signer.seed);
    return transaction.toXdr();
  }

  /** A user's own wallet key, made with the real (unmocked) generator. */
  async function freighter() {
    const stellarLib =
      await vi.importActual<typeof StellarLib>("@stellaros/stellar");
    const keypair = stellarLib.createKeypair();
    return {
      publicKey: keypair.publicKey(),
      seed: stellarLib.rawSeed(keypair),
    };
  }

  it("stores only the public key once the challenge is signed", async () => {
    const user = await freighter();
    const signedChallengeXdr = await signedChallenge(user, user.publicKey);
    const wallet = await wallets.connect(
      BUSINESS,
      OWNER,
      { signedChallengeXdr, label: "Freighter" },
      null,
    );
    expect(wallet).toMatchObject({
      type: "connected",
      publicKey: user.publicKey,
      status: "active",
      isDefaultReceiving: true,
    });
    expect(wallet.verifiedAt).not.toBeNull();
    expect(
      [...store.docs.keys()].some((path) => path.startsWith("wallet_secrets/")),
    ).toBe(false);
  });

  it("rejects a replayed challenge", async () => {
    const user = await freighter();
    const signedChallengeXdr = await signedChallenge(user, user.publicKey);
    await wallets.connect(
      BUSINESS,
      OWNER,
      { signedChallengeXdr, label: "Freighter" },
      null,
    );
    await expect(
      wallets.connect(
        BUSINESS,
        OWNER,
        { signedChallengeXdr, label: "Freighter" },
        null,
      ),
    ).rejects.toMatchObject({ response: { code: "CHALLENGE_INVALID" } });
  });

  it("rejects a challenge signed by a different key", async () => {
    const user = await freighter();
    const attacker = await freighter();
    const signedChallengeXdr = await signedChallenge(attacker, user.publicKey);
    await expect(
      wallets.connect(
        BUSINESS,
        OWNER,
        { signedChallengeXdr, label: "Freighter" },
        null,
      ),
    ).rejects.toMatchObject({ response: { code: "SIGNATURE_INVALID" } });
  });

  it("rejects a challenge issued to another business", async () => {
    const user = await freighter();
    const signedChallengeXdr = await signedChallenge(user, user.publicKey);
    const other = { id: "biz_other", role: "owner" } as BusinessContext;
    await expect(
      wallets.connect(
        other,
        OWNER,
        { signedChallengeXdr, label: "Freighter" },
        null,
      ),
    ).rejects.toMatchObject({ response: { code: "CHALLENGE_INVALID" } });
  });

  it("rejects connecting the same wallet twice", async () => {
    const user = await freighter();
    const signedChallengeXdr = await signedChallenge(user, user.publicKey);
    await wallets.connect(
      BUSINESS,
      OWNER,
      { signedChallengeXdr, label: "Freighter" },
      null,
    );
    await expect(
      wallets.createChallenge(BUSINESS, OWNER, { publicKey: user.publicKey }),
    ).rejects.toMatchObject({ response: { code: "WALLET_ALREADY_CONNECTED" } });
  });

  it("rejects garbage instead of a signed challenge", async () => {
    await expect(
      wallets.connect(
        BUSINESS,
        OWNER,
        { signedChallengeXdr: "AAAA", label: "Freighter" },
        null,
      ),
    ).rejects.toMatchObject({ response: { code: "CHALLENGE_INVALID" } });
  });
});
