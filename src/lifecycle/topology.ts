import path from "node:path";

import type { RenderTarget } from "../contracts/types";
import { pathContains } from "../shared/paths";
import { MANIFEST } from "./constants";

/** Pure cross-target collision checks over planned destinations. */
export function assertPlannedTopology(
  states: Array<{ target: Pick<RenderTarget, "id" | "root" | "files"> }>,
) {
  for (let index = 0; index < states.length; index++) {
    for (let otherIndex = index + 1; otherIndex < states.length; otherIndex++) {
      const left = states[index].target.root;
      const right = states[otherIndex].target.root;

      if (pathContains(left, right) || pathContains(right, left)) {
        throw Error(`Overlapping target roots: ${left} and ${right}`);
      }
    }
  }

  const destinations: Array<{
    target: string;
    relative: string;
    full: string;
  }> = [];
  for (const state of states) {
    destinations.push({
      target: state.target.id,
      relative: MANIFEST,
      full: path.join(state.target.root, ...MANIFEST.split("/")),
    });

    for (const [relative] of state.target.files) {
      destinations.push({
        target: state.target.id,
        relative,
        full: path.join(state.target.root, ...relative.split("/")),
      });
    }
  }

  for (let index = 0; index < destinations.length; index++) {
    const left = destinations[index];
    for (
      let otherIndex = index + 1;
      otherIndex < destinations.length;
      otherIndex++
    ) {
      const right = destinations[otherIndex];
      const foldedLeft = left.full.toLowerCase();
      const foldedRight = right.full.toLowerCase();

      if (foldedLeft === foldedRight) {
        throw Error(
          `Colliding planned destinations: [${left.target}] ${left.relative} ` +
            `and [${right.target}] ${right.relative}`,
        );
      }

      const leftContainsRight = pathContains(foldedLeft, foldedRight);
      const rightContainsLeft = pathContains(foldedRight, foldedLeft);
      if (leftContainsRight || rightContainsLeft) {
        throw Error(
          `File/directory planned destination collision: ` +
            `[${left.target}] ${left.relative} and ` +
            `[${right.target}] ${right.relative}`,
        );
      }
    }
  }
}
