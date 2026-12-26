import { expect, it } from "vitest";

import { plainRefusal } from "./plain";

it("leaves out the sentence that names a command", () => {
  expect(
    plainRefusal(
      "2027-01-01로 옮기면 다른 시즌의 Seminar이 됩니다. sessions_remove로 지우고 sessions_add로 새로 추가해 주세요.",
    ),
  ).toBe("2027-01-01로 옮기면 다른 시즌의 Seminar이 됩니다.");
  expect(plainRefusal("17회는 이미 있습니다.")).toBe("17회는 이미 있습니다.");
  expect(plainRefusal("talks_list로 확인해 주세요.")).toBe("talks_list로 확인해 주세요.");
});
