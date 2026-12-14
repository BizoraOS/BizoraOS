use super::{HelloContract, HelloContractClient};
use soroban_sdk::{vec, Env, String};

#[test]
fn says_hello() {
    let env = Env::default();
    let contract_id = env.register(HelloContract, ());
    let client = HelloContractClient::new(&env, &contract_id);

    let words = client.hello(&String::from_str(&env, "StellarOS"));

    assert_eq!(
        words,
        vec![
            &env,
            String::from_str(&env, "Hello"),
            String::from_str(&env, "StellarOS"),
        ]
    );
}
