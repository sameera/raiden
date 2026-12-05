// Where a deployment keeps its GitHub App settings: RAIDEN_SECRET_STORE in .env.backend.prod.
export type SecretStore = "secrets-manager" | "ssm";

// Unset or blank keeps Secrets Manager. A typo stops the deploy instead of picking a store.
export function parseSecretStore(value: string | undefined): SecretStore {
    const store: string = value?.trim() || "secrets-manager";
    if (store !== "secrets-manager" && store !== "ssm") {
        throw new Error(`RAIDEN_SECRET_STORE must be "secrets-manager" or "ssm", not "${store}"`);
    }
    return store;
}
