import assert from "node:assert/strict";
import test from "node:test";
import { findDeleteExecutor } from "../src/events/messageDelete";

const recentDeletion = {
  createdTimestamp: 10_000,
  targetId: "600000000000000301",
  executorId: "600000000000000302",
  channelId: "200000000000000301",
  count: 1,
};

test("message deletion attribution requires one recent single-message audit match", () => {
  assert.equal(
    findDeleteExecutor(
      [recentDeletion],
      "600000000000000301",
      "200000000000000301",
      12_000
    ),
    "600000000000000302"
  );
  assert.equal(
    findDeleteExecutor(
      [recentDeletion, { ...recentDeletion, executorId: "600000000000000303" }],
      "600000000000000301",
      "200000000000000301",
      12_000
    ),
    null
  );
  assert.equal(
    findDeleteExecutor(
      [{ ...recentDeletion, count: 2 }],
      "600000000000000301",
      "200000000000000301",
      12_000
    ),
    null
  );
  assert.equal(
    findDeleteExecutor(
      [recentDeletion],
      "600000000000000301",
      "200000000000000301",
      20_001
    ),
    null
  );
});
