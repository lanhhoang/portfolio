import { expect, test } from "@playwright/test";
import { login, resetAuthState, sql } from "./fixtures";

// One database and one client address: start every test with an empty inbox and no rate-limit rows.
test.beforeEach(async () => {
  await resetAuthState();
  await sql("delete from contact_messages");
});

test("visitor submits the contact form and the owner sees it in the inbox", async ({ page }) => {
  await page.goto("/fr/contact");
  await page.getByLabel("Nom", { exact: true }).fill("Ada Lovelace");
  await page.getByLabel("E-mail", { exact: true }).fill("ada@example.com");
  await page.getByLabel("Objet", { exact: true }).fill("Un poste");
  await page.getByLabel("Message", { exact: true }).fill("Bonjour, parlons d’un poste.");
  await page.getByRole("button", { name: "Envoyer le message" }).click();
  await expect(page).toHaveURL(/\/fr\/contact\?sent=1$/);
  await expect(page.getByTestId("contact-sent")).toContainText("Message envoyé");

  const rows = await sql("select delivery_state, locale, read_state from contact_messages");
  expect(rows).toHaveLength(1);
  expect(rows[0]).toMatchObject({
    delivery_state: "delivered",
    locale: "fr",
    read_state: "unread",
  });

  await login(page);
  await expect(page.getByTestId("unread-messages")).toContainText("1");
  await page.getByTestId("unread-messages").click();
  await expect(page).toHaveURL(/\/admin\/messages\?filter=unread$/);
  await expect(page.getByTestId("message-row")).toContainText("Un poste");
  await page.getByRole("link", { name: "Un poste" }).click();
  await expect(page.getByTestId("message-body")).toHaveText("Bonjour, parlons d’un poste.");
  await expect(page.getByTestId("message-state")).toHaveText("read");
  await page.goto("/admin");
  await expect(page.getByTestId("unread-messages")).toContainText("0");
});

test("a visitor sees localized errors and keeps what they typed", async ({ page }) => {
  await page.goto("/vi/contact");
  await expect(page.getByLabel("Nội dung", { exact: true })).toHaveValue("");
  await page.getByLabel("Họ tên", { exact: true }).fill("Nguyễn An");
  await page.getByLabel("Email", { exact: true }).fill("not-an-email");
  await page.getByLabel("Chủ đề", { exact: true }).fill("Xin chào");
  await page.getByRole("button", { name: "Gửi tin nhắn" }).click();
  await expect(page.locator("#email-error")).toHaveText("Hãy nhập một địa chỉ email hợp lệ.");
  await expect(page.locator("#body-error")).toHaveText("Vui lòng điền ô này.");
  await expect(page.getByLabel("Họ tên", { exact: true })).toHaveValue("Nguyễn An");
  await expect(page.getByLabel("Chủ đề", { exact: true })).toHaveValue("Xin chào");
  expect(await sql("select id from contact_messages")).toHaveLength(0);
});

test("a visitor's message comes back exactly as typed after an error", async ({ page }) => {
  await page.goto("/en/contact");
  await page.getByLabel("Email", { exact: true }).fill("not-an-email");
  await page.getByLabel("Message", { exact: true }).fill("Line one\nLine two");
  await page.getByRole("button", { name: "Send message" }).click();
  await expect(page.locator("#email-error")).toBeVisible();
  await expect(page.getByLabel("Message", { exact: true })).toHaveValue("Line one\nLine two");
});

test("the owner retries a failed delivery and archives and deletes a message", async ({ page }) => {
  await sql(
    `insert into contact_messages (name, email, subject, body, locale, ip_hash, read_state, delivery_state, last_error, created_at)
     values ('Grace', 'grace@example.com', 'Stuck mail', 'Body that was never emailed', 'en', 'seed', 'unread', 'failed', 'TypeError: fetch failed', ?)`,
    [Date.now()],
  );
  await login(page);
  await expect(page.getByTestId("failed-deliveries")).toContainText("1");
  await page.getByTestId("failed-deliveries").click();
  await expect(page.getByTestId("delivery-badge")).toHaveText("Delivery failed");
  await page.getByRole("link", { name: "Stuck mail" }).click();
  await expect(page.getByText("TypeError: fetch failed")).toBeVisible();

  await page.getByTestId("retry-message").click();
  await expect(page.getByText("Delivered to your inbox.")).toBeVisible();
  await expect(page.getByTestId("delivery-badge")).toHaveText("delivered");
  await expect(page.getByTestId("retry-message")).toHaveCount(0);

  await page.getByTestId("archive-message").click();
  await expect(page.getByTestId("message-state")).toHaveText("archived");
  await page.goto("/admin/messages");
  await expect(page.getByText("No messages here.")).toBeVisible();
  await page.goto("/admin/messages?filter=archived");
  await expect(page.getByTestId("message-row")).toHaveCount(1);

  await page.getByRole("link", { name: "Stuck mail" }).click();
  await page.getByText("Delete message", { exact: true }).click();
  await page.getByRole("button", { name: "Yes, delete message" }).click();
  await expect(page).toHaveURL(/\/admin\/messages\?deleted=1$/);
  await expect(page.getByText("Message deleted.")).toBeVisible();
  expect(await sql("select id from contact_messages")).toHaveLength(0);
});

test("the contact page content security policy allows Turnstile", async ({ request }) => {
  const response = await request.get("/en/contact");
  expect(response.status()).toBe(200);
  const csp = response.headers()["content-security-policy"] ?? "";
  const script = csp.split(";").find((d) => d.trim().startsWith("script-src")) ?? "";
  expect(script).toContain("'self'");
  expect(script).toContain("https://challenges.cloudflare.com");
  expect(csp).toMatch(/frame-src[^;]*https:\/\/challenges\.cloudflare\.com/);
});

test("the contact form is not reachable as an admin action", async ({ request }) => {
  // A public visitor may post contact.send but never an admin.messages action (Review Focus 3 covers admin.* in general).
  const response = await request.post("/en/contact?_action=admin.messages.remove", {
    headers: { "Sec-Fetch-Site": "same-origin" },
    form: { id: "1" },
    maxRedirects: 0,
  });
  expect(response.status()).toBe(401);
});
