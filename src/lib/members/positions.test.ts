import { describe, expect, it } from "vitest";

import {
  formatPositions,
  highestTitle,
  leadPositions,
  positionCode,
  positionLabel,
} from "./positions";

describe("a position", () => {
  it("is named with the generation that holds it", () => {
    expect(positionLabel({ generation: "9기", title: "기술학술부장" })).toBe("9기 기술학술부장");
    expect(positionCode("기술학술부장", 9)).toBe("tech_lead:9");
  });
});

describe("formatPositions", () => {
  const row = (generation: string, title: string) => ({ title, generation });

  it("joins the generation and the title", () => {
    expect(formatPositions([row("8기", "회장")])).toBe("8기 회장");
  });

  it("orders by generation number, then president first", () => {
    expect(formatPositions([row("10기", "회장"), row("8기", "부회장"), row("8기", "회장")])).toBe(
      "8기 회장, 8기 부회장, 10기 회장",
    );
  });

  it("shows only 회장 and 부회장", () => {
    expect(formatPositions([row("9기", "기술학술부장"), row("8기", "부회장")])).toBe("8기 부회장");
    expect(formatPositions([row("9기", "기술학술부장")])).toBe("");
  });

  it("leaves the leads of departments to leadPositions", () => {
    const rows = [row("9기", "기술학술부장"), row("8기", "부회장"), row("8기", "기획집행부장")];
    expect(leadPositions(rows)).toEqual([
      { generation: "8기", title: "기획집행부장" },
      { generation: "9기", title: "기술학술부장" },
    ]);
    expect(leadPositions(undefined)).toEqual([]);
  });

  it("is empty without titles", () => {
    expect(formatPositions([])).toBe("");
    expect(formatPositions(null)).toBe("");
    expect(formatPositions(undefined)).toBe("");
  });
});

it("tells 회장 from 부회장, whichever came first", () => {
  expect(highestTitle("8기 회장")).toBe("회장");
  expect(highestTitle("8기 부회장")).toBe("부회장");
  expect(highestTitle("7기 부회장, 8기 회장")).toBe("회장");
  expect(highestTitle("부회장")).toBe("부회장");
  expect(highestTitle("기술학술부장")).toBeNull();
  expect(highestTitle("")).toBeNull();
});
