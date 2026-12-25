import { expect, test, type Page } from "@playwright/test";

const pages = [
  { path: "/", heading: "AIKU" },
  { path: "/about", heading: "고려대학교 딥러닝 학회 AIKU" },
  { path: "/activities", heading: "AIKU의 학술 활동과 교류 행사" },
  { path: "/projects", heading: "시즌별 프로젝트" },
  { path: "/members", heading: "AIKU Members" },
  { path: "/news", heading: "AIKU News" },
  { path: "/publications", heading: "AIKU Publications" },
  { path: "/contact", heading: "AIKU Contact" },
];

function trackErrors(page: Page) {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  return errors;
}

for (const { path, heading } of pages) {
  test(`${path} renders without errors or horizontal overflow`, async ({ page }) => {
    const errors = trackErrors(page);
    await page.goto(path);
    // The home page title is the AIKU wordmark image, so match the accessible name.
    await expect(page.getByRole("heading", { level: 1, name: heading })).toBeVisible();
    // The menu is collapsed (display: none) on small screens, so check presence only.
    await expect(page.locator("nav#site-nav")).toBeAttached();

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
    expect(errors).toEqual([]);
  });
}

test("projects are for members: a visitor is asked to sign in and sent back", async ({ page }) => {
  await page.goto("/projects");
  const notice = page.getByText("프로젝트는 로그인한 학회원만 볼 수 있습니다.");
  await expect(notice).toBeVisible();
  await expect(page.locator("nav#site-nav a[href='/projects']")).toHaveCount(0);
  await expect(page.getByRole("link", { name: "로그인하러 가기" })).toHaveAttribute(
    "href",
    "/login?next=%2Fprojects",
  );
});

test("legacy .html URLs redirect to the new routes", async ({ page }) => {
  await page.goto("/alumni.html");
  await expect(page).toHaveURL(/\/members$/);
  await page.goto("/activities.html#activity-seminar");
  await expect(page).toHaveURL(/\/activities#activity-seminar$/);
});

test("mobile navigation opens, locks scrolling and closes with Escape", async ({
  page,
  isMobile,
}) => {
  test.skip(!isMobile, "The menu button only exists on small screens.");
  await page.goto("/about");
  const toggle = page.getByRole("button", { name: "메뉴 열기" });
  await toggle.click();
  const nav = page.getByRole("navigation", { name: "주요 메뉴" });
  await expect(nav).toBeVisible();
  // The last link must be on screen: the menu once collapsed to the header's height.
  await expect(nav.getByRole("link", { name: "Login" })).toBeInViewport();
  expect(await page.evaluate(() => document.body.style.overflow)).toBe("hidden");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("navigation", { name: "주요 메뉴" })).toBeHidden();
});
