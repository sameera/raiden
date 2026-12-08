import { readSavedAddresses, type SavedAddresses } from "@raiden/shared";

// The web view addresses built into this extension. The build checks them and sets the constant in
// the frame and settings bundles. Without the constant there are none. A malformed value is read
// as no entries.
export const builtInAddresses: SavedAddresses = readSavedAddresses(
    typeof __RAIDEN_BUILT_IN_ADDRESSES__ === "undefined" ? {} : __RAIDEN_BUILT_IN_ADDRESSES__,
);
