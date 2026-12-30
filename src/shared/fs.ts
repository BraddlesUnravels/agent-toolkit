import { lstat } from "node:fs/promises";

import { errorCode } from "./util";

export async function statOrNull(location: string) {
  try {
    return await lstat(location);
  } catch (error) {
    if (errorCode(error) === "ENOENT") return null;
    throw error;
  }
}
