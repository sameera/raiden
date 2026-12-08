// The saved web view addresses (#169 D3, D4): one record, one entry per repository owner, keyed by
// the owner in lower case. Host-agnostic; the extension supplies the storage.

export const SAVED_ADDRESSES_KEY: string = "webViewAddresses";

export interface SavedAddress {
    // The owner as the person typed it.
    owner: string;
    // An absolute https address, or an address on localhost, with no credentials and no fragment.
    address: string;
}

// Keyed by the owner in lower case.
export type SavedAddresses = Record<string, SavedAddress>;

export type Check<T> = ({ ok: true } & T) | { ok: false; reason: string };

// A GitHub owner name: 1 to 39 letters, digits and single hyphens, never at either end.
const OWNER_NAME: RegExp = /^(?!-)(?!.*--)[A-Za-z0-9-]{1,39}(?<!-)$/;

export function isOwnerName(owner: string): boolean {
    return OWNER_NAME.test(owner);
}

export function ownerKey(owner: string): string {
    return owner.toLowerCase();
}

export function checkOwner(owner: string): Check<{}> {
    return isOwnerName(owner)
        ? { ok: true }
        : { ok: false, reason: "Enter a GitHub owner name: letters, digits and single hyphens, up to 39 characters." };
}

// Checks a typed address. The saved form drops the fragment, because the extension writes its own
// fragment onto the address it frames (D4).
export function checkAddress(text: string): Check<{ address: string }> {
    let url: URL;
    try {
        url = new URL(text.trim());
    } catch {
        return { ok: false, reason: "Enter a full address, such as https://raiden.example.com." };
    }
    const onLocalhost: boolean = url.protocol === "http:" && url.hostname === "localhost";
    if (url.protocol !== "https:" && !onLocalhost) {
        return { ok: false, reason: "The address must use https, or be on localhost." };
    }
    if (url.username !== "" || url.password !== "") {
        return { ok: false, reason: "The address must not contain a user name or password." };
    }
    url.hash = "";
    return { ok: true, address: url.href };
}

// Reads what storage returned. Anything that is not a well-formed entry is ignored.
export function readSavedAddresses(raw: unknown): SavedAddresses {
    const out: SavedAddresses = {};
    if (typeof raw !== "object" || raw === null) {
        return out;
    }
    for (const [key, value] of Object.entries(raw)) {
        const entry = value as { owner?: unknown; address?: unknown } | null;
        if (
            typeof entry === "object" &&
            entry !== null &&
            typeof entry.owner === "string" &&
            typeof entry.address === "string" &&
            isOwnerName(entry.owner) &&
            key === ownerKey(entry.owner)
        ) {
            out[key] = { owner: entry.owner, address: entry.address };
        }
    }
    return out;
}

export function addressFor(saved: SavedAddresses, owner: string): SavedAddress | undefined {
    const key: string = ownerKey(owner);
    return Object.hasOwn(saved, key) ? saved[key] : undefined;
}

// Saving for an owner that has an entry replaces it, whatever the letter case.
export function withAddress(saved: SavedAddresses, owner: string, address: string): SavedAddresses {
    return { ...saved, [ownerKey(owner)]: { owner, address } };
}

export function withoutAddress(saved: SavedAddresses, owner: string): SavedAddresses {
    const out: SavedAddresses = { ...saved };
    delete out[ownerKey(owner)];
    return out;
}

// The entries in owner order, for a list.
export function listAddresses(saved: SavedAddresses): SavedAddress[] {
    return Object.values(saved).sort((a, b) => ownerKey(a.owner).localeCompare(ownerKey(b.owner)));
}

// Reads the built-in addresses from the build setting: comma-separated `owner=address` pairs.
// Blank items are skipped. Any bad item fails the whole value and the reason names that item.
export function parseBuiltInAddresses(text: string): Check<{ addresses: SavedAddresses }> {
    let addresses: SavedAddresses = {};
    for (const item of text.split(",").map((part: string) => part.trim())) {
        if (item === "") {
            continue;
        }
        const split: number = item.indexOf("=");
        if (split < 0) {
            return { ok: false, reason: `"${item}" must be owner=address.` };
        }
        const owner: string = item.slice(0, split).trim();
        const ownerCheck = checkOwner(owner);
        if (!ownerCheck.ok) {
            return { ok: false, reason: `Owner "${owner}" in "${item}": ${ownerCheck.reason}` };
        }
        const addressCheck = checkAddress(item.slice(split + 1));
        if (!addressCheck.ok) {
            return { ok: false, reason: `Address for "${owner}" in "${item}": ${addressCheck.reason}` };
        }
        if (addressFor(addresses, owner)) {
            return { ok: false, reason: `Owner "${owner}" is listed twice.` };
        }
        addresses = withAddress(addresses, owner, addressCheck.address);
    }
    return { ok: true, addresses };
}

// The addresses in effect: the built-in ones, with a saved address replacing the built-in one for
// the same owner.
export function mergeAddresses(builtIn: SavedAddresses, saved: SavedAddresses): SavedAddresses {
    return { ...builtIn, ...saved };
}
