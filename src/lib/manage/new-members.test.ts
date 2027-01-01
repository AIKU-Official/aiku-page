import { describe, expect, it } from "vitest";

import {
  addRow,
  changeRow,
  namelessRow,
  openingRows,
  pasted,
  removeRow,
  typedRows,
} from "./new-members";

const person = (name: string, department = "", grade: "junior" | "senior" = "junior") => ({
  name,
  department,
  grade,
});

describe("the table of new members", () => {
  it("opens with a few empty rows, or with those planned", () => {
    expect(openingRows([])).toHaveLength(3);
    expect(openingRows([person("홍길동")])).toEqual([person("홍길동")]);
  });

  it("is a row longer or shorter at each press, and never without one", () => {
    const two = [person("홍길동"), person("김철수")];
    expect(addRow(two)).toEqual([...two, person("")]);
    expect(removeRow(two, 0)).toEqual([person("김철수")]);
    expect(removeRow([person("홍길동")], 0)).toEqual([person("")]);
    expect(changeRow(two, 1, { grade: "senior" })[1]).toEqual(person("김철수", "", "senior"));
  });

  it("finds a department without a name", () => {
    expect(namelessRow([person("홍길동"), person(" ", "통계학과")])).toBe(2);
    expect(namelessRow(openingRows([person("홍길동")]))).toBe(0);
  });
});

describe("what is pasted", () => {
  const empty = openingRows([]);

  it("fills the rows from a spreadsheet, without its heads", () => {
    const text = "이름\t학과\t직급\r\n홍길동\t컴퓨터학과\t\r\n\r\n김철수\t통계학과\t시니어\r\n";
    expect(typedRows(pasted(empty, 0, "name", text)!)).toEqual([
      person("홍길동", "컴퓨터학과"),
      person("김철수", "통계학과", "senior"),
    ]);
  });

  it("reads a list as text the same", () => {
    expect(typedRows(pasted(empty, 0, "name", "홍길동, 컴퓨터학과\n이영희, senior")!)).toEqual([
      person("홍길동", "컴퓨터학과"),
      person("이영희", "", "senior"),
    ]);
  });

  it("goes down from the cell it is pasted in and leaves the rest", () => {
    const rows = openingRows([person("홍길동"), person("김철수", "", "senior"), person("이영희")]);
    expect(typedRows(pasted(rows, 1, "department", "통계학과\n수학과")!)).toEqual([
      person("홍길동"),
      person("김철수", "통계학과", "senior"),
      person("이영희", "수학과"),
    ]);
  });

  it("leaves a plain word to the field", () => {
    expect(pasted(empty, 0, "name", "홍길동")).toBeNull();
    expect(pasted(empty, 0, "department", "수학과, 통계학과")).toBeNull();
  });
});
