// The backend stack: the Raiden table, the backend function, its function URL, its role, its
// log group and its three settings stores (D2, D4, D5, D6).
import { CfnOutput, Duration, RemovalPolicy, Stack, type StackProps } from "aws-cdk-lib";
import { AttributeType, BillingMode, Table } from "aws-cdk-lib/aws-dynamodb";
import { PolicyStatement, Role, ServicePrincipal } from "aws-cdk-lib/aws-iam";
import { Architecture, Code, Function as LambdaFunction, FunctionUrlAuthType, Runtime } from "aws-cdk-lib/aws-lambda";
import { LogGroup, RetentionDays } from "aws-cdk-lib/aws-logs";
import { CfnSecret } from "aws-cdk-lib/aws-secretsmanager";
import type { Construct } from "constructs";
import {
    CLIENT_SECRET_NAME,
    CLIENT_SECRET_PARAMETER,
    FUNCTION_NAME,
    SIGNIN_SETTINGS_NAME,
    SIGNIN_SETTINGS_PARAMETER,
    TABLE_NAME,
    TERMINAL_SECRET_NAME,
    TERMINAL_SECRET_PARAMETER,
} from "./names.ts";
import type { SecretStore } from "./secret-store.ts";

export interface BackendStackProps extends StackProps {
    // The backend zip. The build is repeatable, so an unchanged checkout gives the same asset
    // hash and the deploy uploads nothing (D8, G2).
    codePath: string;
    // Where the GitHub App settings are kept. Secrets Manager when not given.
    secretStore?: SecretStore;
}

// What the function, its role and the commands need to know about the three settings stores.
interface Stores {
    clientSecretId: string;
    signInSettingsId: string;
    terminalSecretId: string;
    read: PolicyStatement;
}

// Three stores created with no value. The stack never writes one, so a later stack change can never
// reset what the settings command wrote, and no secret is in a template (D6, G7). Each client
// secret has a store of its own, so the web view update can read the client ID without ever reading
// the secret (G9).
function secretsManagerStores(stack: Stack): Stores {
    const clientSecret: CfnSecret = new CfnSecret(stack, "ClientSecret", {
        name: CLIENT_SECRET_NAME,
        description: "Raiden: the GitHub App's client secret. Written by pnpm aws:settings.",
    });
    const terminalSecret: CfnSecret = new CfnSecret(stack, "TerminalClientSecret", {
        name: TERMINAL_SECRET_NAME,
        description: "Raiden: the client secret of the GitHub App for terminals. Written by pnpm aws:settings.",
    });
    const signInSettings: CfnSecret = new CfnSecret(stack, "SignInSettings", {
        name: SIGNIN_SETTINGS_NAME,
        description:
            "Raiden: the GitHub Apps' client IDs, allowed return addresses and allowed origins. Written by pnpm aws:settings.",
    });
    return {
        clientSecretId: clientSecret.ref,
        signInSettingsId: signInSettings.ref,
        terminalSecretId: terminalSecret.ref,
        read: new PolicyStatement({
            actions: ["secretsmanager:GetSecretValue"],
            resources: [clientSecret.ref, signInSettings.ref, terminalSecret.ref],
        }),
    };
}

// The stack defines no parameter: CloudFormation cannot create a SecureString, so the settings
// command creates them, encrypted with the account's default aws/ssm key.
function parameterStores(stack: Stack): Stores {
    return {
        clientSecretId: CLIENT_SECRET_PARAMETER,
        signInSettingsId: SIGNIN_SETTINGS_PARAMETER,
        terminalSecretId: TERMINAL_SECRET_PARAMETER,
        read: new PolicyStatement({
            actions: ["ssm:GetParameter"],
            resources: [CLIENT_SECRET_PARAMETER, SIGNIN_SETTINGS_PARAMETER, TERMINAL_SECRET_PARAMETER].map((name: string) =>
                stack.formatArn({ service: "ssm", resource: "parameter", resourceName: name.slice(1) }),
            ),
        }),
    };
}

export class BackendStack extends Stack {
    constructor(scope: Construct, id: string, props: BackendStackProps) {
        super(scope, id, props);

        // Same key shape as backend/local/table.json (G14). Kept through stack deletion and
        // protected from deletion, so stored data survives every update (D5, G13).
        const table: Table = new Table(this, "Table", {
            tableName: TABLE_NAME,
            partitionKey: { name: "pk", type: AttributeType.STRING },
            sortKey: { name: "sk", type: AttributeType.STRING },
            billingMode: BillingMode.PAY_PER_REQUEST,
            deletionProtection: true,
            removalPolicy: RemovalPolicy.RETAIN,
        });

        const logs: LogGroup = new LogGroup(this, "Logs", {
            logGroupName: `/aws/lambda/${FUNCTION_NAME}`,
            retention: RetentionDays.ONE_MONTH,
            removalPolicy: RemovalPolicy.RETAIN,
        });

        const stores: Stores =
            props.secretStore === "ssm" ? parameterStores(this) : secretsManagerStores(this);

        // No managed policy: the role may use only its table, its three stores and its own logs (G12).
        const role: Role = new Role(this, "Role", {
            assumedBy: new ServicePrincipal("lambda.amazonaws.com"),
        });
        role.addToPolicy(
            new PolicyStatement({
                actions: ["dynamodb:DescribeTable", "dynamodb:Query", "dynamodb:PutItem", "dynamodb:DeleteItem"],
                resources: [table.tableArn],
            }),
        );
        role.addToPolicy(stores.read);
        role.addToPolicy(
            new PolicyStatement({
                actions: ["logs:CreateLogStream", "logs:PutLogEvents"],
                resources: [logs.logGroupArn],
            }),
        );

        const fn: LambdaFunction = new LambdaFunction(this, "Function", {
            functionName: FUNCTION_NAME,
            runtime: Runtime.PROVIDED_AL2023,
            architecture: Architecture.ARM_64,
            handler: "bootstrap",
            code: Code.fromAsset(props.codePath),
            role,
            logGroup: logs,
            memorySize: 256,
            timeout: Duration.seconds(30),
            // Store identifiers only; the backend reads the values at start (D6).
            environment: {
                RAIDEN_TABLE: TABLE_NAME,
                RAIDEN_CLIENT_SECRET_ID: stores.clientSecretId,
                RAIDEN_SIGNIN_SETTINGS_ID: stores.signInSettingsId,
                RAIDEN_TERMINAL_SECRET_ID: stores.terminalSecretId,
            },
        });

        // The backend answers preflights and origin checks itself, so the URL adds no
        // cross-origin policy of its own (D4, G6).
        const url = fn.addFunctionUrl({ authType: FunctionUrlAuthType.NONE });

        new CfnOutput(this, "BackendUrl", { value: url.url });
        new CfnOutput(this, "FunctionName", { value: fn.functionName });
        // A secret's ARN or a parameter's name, depending on the store.
        new CfnOutput(this, "ClientSecretArn", { value: stores.clientSecretId });
        new CfnOutput(this, "TerminalClientSecretArn", { value: stores.terminalSecretId });
        new CfnOutput(this, "SignInSettingsArn", { value: stores.signInSettingsId });
    }
}
