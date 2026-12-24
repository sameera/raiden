// Fixed names of the Raiden deployment. One deployment lives in one AWS account and region, so
// fixed names are safe, and a change that would replace the table or the function fails instead of
// silently creating an empty table or a new address (D4, D5).
export const BACKEND_STACK: string = "RaidenBackend";
export const TABLE_NAME: string = "raiden";
export const FUNCTION_NAME: string = "raiden-backend";
export const WEB_STACK: string = "RaidenWeb";
export const CLIENT_SECRET_NAME: string = "raiden/github-client-secret";
export const TERMINAL_SECRET_NAME: string = "raiden/github-terminal-client-secret";
export const SIGNIN_SETTINGS_NAME: string = "raiden/signin-settings";
// The same three stores as SSM parameters. The leading slash is how the backend and the commands
// tell a parameter name from a secret's ARN.
export const CLIENT_SECRET_PARAMETER: string = `/${CLIENT_SECRET_NAME}`;
export const TERMINAL_SECRET_PARAMETER: string = `/${TERMINAL_SECRET_NAME}`;
export const SIGNIN_SETTINGS_PARAMETER: string = `/${SIGNIN_SETTINGS_NAME}`;
export const BOOTSTRAP_STACK: string = "CDKToolkit";
// The backend zip that `nx run backend:build` writes.
export const LAMBDA_ZIP: string = ".tmp/lambda.zip";
