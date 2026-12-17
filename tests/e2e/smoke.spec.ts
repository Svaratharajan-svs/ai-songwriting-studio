import { test, expect } from "@playwright/test";
test("unauthenticated visitor is sent to login", async ({ page }) => {
  await page.goto("/dashboard");
  await expect(page).toHaveURL(/login/);
});
test("registration page describes starter credits", async ({ page }) => {
  await page.goto("/register");
  await expect(page.getByText(/10 starter credits/i)).toBeVisible();
});
