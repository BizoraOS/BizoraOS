# Google Cloud setup

- **Status:** Clients configured in the API; no business logic uses them yet.
  Project resources are created with `scripts/gcp-setup.sh`.
- **Related:** [system architecture](system-architecture.md),
  [Firebase setup](firebase.md),
  [ADR 0005](../decisions/0005-stellar-key-custody.md) (key custody),
  [development guide](../development-guide.md).

## What lives where

| Piece                       | Location                                                 | Inject / use                                                  |
| --------------------------- | -------------------------------------------------------- | ------------------------------------------------------------- |
| Vertex AI (Gemini)          | `services/api/src/modules/gcp/gcp.module.ts`             | `@Inject(VERTEX_AI) ai: GoogleGenAI`                          |
| Secret Manager              | `services/api/src/modules/gcp/secret-manager.service.ts` | `SecretManagerService.getSecret(name)`                        |
| Cloud KMS                   | `services/api/src/modules/gcp/kms.service.ts`            | `KmsService.encrypt/decrypt(KMS_KEYS.stellarSigning, …)`      |
| Cloud Storage               | `services/api/src/modules/gcp/cloud-storage.service.ts`  | `CloudStorageService.createUploadUrl/createDownloadUrl`       |
| Cloud Logging, Error Report | `services/api/src/modules/gcp/cloud-logging.ts`          | Wired into pino by `services/api/src/config/logger.config.ts` |
| Project setup               | `scripts/gcp-setup.sh`                                   | APIs, service account, IAM, KMS, Artifact Registry            |

`GcpModule` is global, like `FirebaseModule`. Every client authenticates with
**Application Default Credentials (ADC)** and connects lazily, on first use.
The API therefore starts without network access or credentials, and no key
file or credential variable exists in any environment.

## Configuration

| Variable                  | Default       | Used by                                              |
| ------------------------- | ------------- | ---------------------------------------------------- |
| `GCP_PROJECT_ID`          | (required)    | All clients; trace links in logs                     |
| `VERTEX_AI_LOCATION`      | `global`      | Vertex AI                                            |
| `KMS_LOCATION`            | `us-central1` | Cloud KMS key path                                   |
| `KMS_KEY_RING`            | `stellaros`   | Cloud KMS key path                                   |
| `FIREBASE_STORAGE_BUCKET` | (required)    | Signed URLs (the Firebase bucket is a normal bucket) |

Locally, `GCP_PROJECT_ID=demo-stellaros` lets the API start; calls to Google
Cloud fail until you point it at a real project.

## Services

### Vertex AI (Gemini)

The [Google Gen AI SDK](https://github.com/googleapis/js-genai) (`@google/genai`)
in Vertex AI mode (`vertexai: true`), with `project` and `location` from env.
We use Vertex AI rather than the Gemini Developer API so that calls run under
the project's IAM, data governance and billing, with no API key to manage.

```ts
const response = await this.ai.models.generateContent({
  model: "gemini-…",
  contents: "…",
});
```

Agent output is untrusted: validate it with zod before acting on it
(AGENTS.md, [agents](../agents/agents.md)).

### Secret Manager

`getSecret("horizon-api-key")` reads `projects/$GCP_PROJECT_ID/secrets/horizon-api-key/versions/latest`
and returns its value as UTF-8 text. Values are cached in memory for the life
of the process, so a rotated secret takes effect on the next deploy or
restart. Failed reads are not cached. Never log a returned value.

### Cloud KMS

`KmsService` encrypts and decrypts with a named symmetric key in the
`KMS_KEY_RING` key ring. Key names are a typed list (`KMS_KEYS`) so a typo is
a compile error. Today there is one key, `stellar-signing`, which will wrap
the per-business data keys that encrypt Stellar secret keys (envelope
encryption, [ADR 0005](../decisions/0005-stellar-key-custody.md)).

- KMS encrypts at most 64 KiB, which is why it wraps data keys rather than
  data.
- Pass `additionalAuthenticatedData` (for example the `businessId`) to both
  `encrypt` and `decrypt`. A ciphertext then only decrypts in the same
  context, so one tenant's wrapped key can't be used for another.
- The key rotates every 90 days. Old versions stay enabled, so existing
  ciphertexts keep decrypting.
- Every decrypt is recorded in Cloud Audit Logs.

### Cloud Storage

Clients never access the bucket directly (`infra/storage.rules` denies all).
The API checks the request, then returns a V4 signed URL valid for 15 minutes
by default (7 days at most):

- `createUploadUrl(path, contentType, { maxBytes })`: the client `PUT`s the
  file with exactly that `Content-Type` header (and, with `maxBytes`,
  `x-goog-content-length-range: 0,<maxBytes>`, so larger files are rejected).
- `getMetadata(path)`: size and type of an uploaded object, checked before it
  is used.
- `createDownloadUrl(path)`: the client `GET`s the file.

Object paths must start with `businesses/{businessId}/`, taken from the
session, never from client input alone (AGENTS.md, multi-tenancy).

**Browser uploads need bucket CORS.** The web app `PUT`s logos straight to the
signed URL, so the bucket must allow the web origin. Set it once per
environment (not yet in `scripts/gcp-setup.sh`):

```json
[
  {
    "origin": ["https://app.example.com"],
    "method": ["PUT"],
    "responseHeader": ["Content-Type", "x-goog-content-length-range"],
    "maxAgeSeconds": 3600
  }
]
```

`gcloud storage buckets update gs://$BUCKET --cors-file=cors.json`

**Signing needs a service account.** A V4 URL is signed with a service
account's key. On Cloud Run the runtime service account has no key file, so
the library calls the IAM Credentials `signBlob` API as that account, which
needs `roles/iam.serviceAccountTokenCreator` on itself. Locally, your user
credentials can't sign at all: use impersonated ADC (see
[Local development](#local-development)).

### Cloud Logging and Error Reporting

Cloud Run sends every JSON line the API writes to stdout to Cloud Logging. No
client library or role is needed; the work is in the line format, set in
`config/logger.config.ts`:

| Field                                                         | Purpose                                                                                                             |
| ------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| `severity`                                                    | Mapped from the pino level (`warn` → `WARNING`, `fatal` → `CRITICAL`)                                               |
| `message`                                                     | The log message shown in the Logs Explorer                                                                          |
| `time`                                                        | RFC 3339 timestamp used as the entry time                                                                           |
| `logging.googleapis.com/trace`, `…/spanId`, `…/trace_sampled` | From the `traceparent` (or `X-Cloud-Trace-Context`) header Cloud Run adds; groups a request's lines under its trace |
| `requestId`                                                   | Our request id, on every line and every error response                                                              |
| `stack_trace`                                                 | Copied from `err.stack`, so Error Reporting picks up the entry                                                      |

**Error Reporting** groups every `ERROR` or `CRITICAL` entry that carries a
stack trace. Unknown errors logged by `AllExceptionsFilter` (500s) are
reported automatically. A `warn` with a stack is not.

## IAM

The API runs on Cloud Run as its own service account, `stellaros-api`,
never the default compute account. It gets only these roles, at the
narrowest scope that works:

| Role                                         | Granted on                       | Why                                                                                                      |
| -------------------------------------------- | -------------------------------- | -------------------------------------------------------------------------------------------------------- |
| `roles/aiplatform.user`                      | Project                          | Call Gemini on Vertex AI. Vertex AI has no per-model resource to bind to                                 |
| `roles/secretmanager.secretAccessor`         | Project                          | Read secret values. Narrow to individual secrets once the list is stable                                 |
| `roles/cloudkms.cryptoKeyEncrypterDecrypter` | The `stellar-signing` key only   | Encrypt and decrypt with that one key. Cannot manage, rotate or destroy keys. No other identity holds it |
| `roles/storage.objectUser`                   | The Firebase Storage bucket only | Create and read objects, needed for signed upload and download URLs to work. No bucket or IAM admin      |
| `roles/iam.serviceAccountTokenCreator`       | The service account itself       | Lets the account call `signBlob` as itself to sign Storage URLs, since it has no key file                |
| `roles/datastore.user`                       | Project                          | Read and write Firestore through the Admin SDK ([firebase.md](firebase.md))                              |
| `roles/firebaseauth.admin`                   | Project                          | Verify sessions and set role custom claims through the Admin SDK                                         |

Not granted, on purpose:

- **No logging roles.** Cloud Run ingests stdout itself; Error Reporting reads
  from Cloud Logging.
- **No Artifact Registry roles.** Cloud Run's service agent pulls the image,
  not the runtime account.
- **No owner, editor or `*.admin` roles** beyond Firebase Auth, and no key
  files.

Future accounts (`payments-watcher`, jobs, CI deployer) get their own,
narrower sets ([system architecture](system-architecture.md), section 9).

## Running the setup script

Requires the [gcloud CLI](https://cloud.google.com/sdk/docs/install) and an
account that can administer the project. Run once per environment:

```sh
gcloud auth login
PROJECT_ID=stellaros-staging scripts/gcp-setup.sh --dry-run   # review the commands
PROJECT_ID=stellaros-staging scripts/gcp-setup.sh             # apply
```

It prints every command before running it and asks before each IAM change and
before creating the KMS key ring and key, which **can never be deleted** (only
their key versions can be destroyed). It skips resources that already exist,
so re-running it is safe. In order, it:

1. Enables the APIs: Vertex AI, Secret Manager, Cloud KMS, Cloud Storage, IAM
   Credentials (for `signBlob`), Cloud Logging, Error Reporting, Cloud Trace,
   Artifact Registry and Cloud Run.
2. Creates the `stellaros-api` service account.
3. Grants the project-level roles above.
4. Grants the account `serviceAccountTokenCreator` on itself, and optionally
   on a developer (`DEV_MEMBER=user:you@example.com`) for local signing.
5. Creates the `stellaros` key ring and the `stellar-signing` key (symmetric,
   90-day rotation, `KMS_PROTECTION_LEVEL=hsm` for HSM) and binds the
   encrypter/decrypter role on that key.
6. Grants `storage.objectUser` on the Firebase Storage bucket (`BUCKET`,
   default `$PROJECT_ID.firebasestorage.app`).
7. Creates the `stellaros` Docker repository in Artifact Registry
   (`$REGION-docker.pkg.dev/$PROJECT_ID/stellaros`).

Overrides (`REGION`, `KMS_KEY_RING`, `SA_NAME`, …) are listed at the top of
the script. If you change `KMS_KEY_RING` or the region, set the same values
in the API's `KMS_KEY_RING` and `KMS_LOCATION`.

## Local development

Every client uses ADC, so log in once:

```sh
gcloud auth application-default login
```

Then set `GCP_PROJECT_ID` in `services/api/.env` to a real project (staging,
never production) where your user has the roles you need.

Signed Storage URLs need a service account identity. Ask for
`DEV_MEMBER` access (step 4 of the script), then log in with impersonation
instead:

```sh
gcloud auth application-default login --impersonate-service-account=stellaros-api@stellaros-staging.iam.gserviceaccount.com
```

The API then runs locally with exactly the service account's permissions,
which also catches missing IAM grants before deploy. Run
`gcloud auth application-default login` again to go back to your own
credentials.

## Troubleshooting

| Symptom                                                        | Fix                                                                                          |
| -------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| `Invalid environment variables … GCP_PROJECT_ID`               | Copy the Google Cloud block from `services/api/.env.example` into `.env`                     |
| "Could not load the default credentials"                       | Run `gcloud auth application-default login`                                                  |
| Signed URL: "Cannot sign data without `client_email`"          | You're using user ADC. Log in with `--impersonate-service-account` (see above)               |
| Signed URL on Cloud Run: `iam.serviceAccounts.signBlob` denied | Re-run step 4 of the setup script, and check `iamcredentials.googleapis.com` is enabled      |
| `PERMISSION_DENIED` from Vertex AI, KMS or Secret Manager      | The API isn't enabled, or the account lacks the role in the table above                      |
| Vertex AI model not found                                      | The model isn't served in `VERTEX_AI_LOCATION`. Use `global` or a region that serves it      |
| Logs have no trace link                                        | Expected locally: only requests through Cloud Run (or with a `traceparent` header) carry one |
