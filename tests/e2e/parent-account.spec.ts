import { randomUUID } from "node:crypto";
import { expect,test } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

async function inboxLink(request: import("@playwright/test").APIRequestContext, email:string, subject:string) {
  let message:{ID:string}|undefined;
  await expect.poll(async()=>{
    const inbox=await(await request.get("http://127.0.0.1:8025/api/v1/messages")).json();
    message=inbox.messages.find((item:{Subject:string;To:{Address:string}[]})=>item.Subject===subject && item.To.some(to=>to.Address===email));
    return !!message;
  }).toBe(true);
  const detail=await(await request.get(`http://127.0.0.1:8025/api/v1/message/${message!.ID}`)).json();
  return detail.Text.match(/https?:\/\/\S+/)[0] as string;
}

test("parent can verify, manage, export, recover and delete their account",async({page,request})=>{
  const email=`browser-${randomUUID()}@example.test`;
  const password="A happy parent password 123!";
  const newPassword="A fresh parent password 456!";
  await page.goto("/account");
  await expect(page).toHaveURL(/\/sign-in/);
  await page.goto("/sign-up");
  await page.getByLabel("Your name",{exact:true}).fill("Taylor Parent");
  await page.getByLabel("Email address",{exact:true}).fill(email);
  await page.getByLabel("Password",{exact:true}).fill(password);
  await page.getByRole("checkbox",{name:/I am a parent/}).check();
  await page.getByRole("button",{name:"Create my account",exact:true}).click();
  await expect(page.getByRole("heading",{name:"Check your inbox"})).toBeVisible();
  await page.goto(await inboxLink(request,email,"Confirm your Rootnest email"));
  await expect(page.getByText("Your email is confirmed. You can sign in now.")).toBeVisible();
  await page.getByLabel("Email address",{exact:true}).fill(email);
  await page.getByLabel("Password",{exact:true}).fill(password);
  await page.getByRole("button",{name:"Sign in",exact:true}).click();
  await expect(page.getByRole("heading",{name:"Your parent account"})).toBeVisible();
  await page.getByLabel("Your name",{exact:true}).fill("Taylor Updated");
  await page.getByRole("button",{name:"Save name"}).click();
  await expect(page.getByText("Your name has been updated.")).toBeVisible();
  const exported=await page.request.get("/api/account/export");
  expect(exported.status()).toBe(200);
  const data=await exported.json();
  expect(data.profile.email).toBe(email);
  expect(data.profile.name).toBe("Taylor Updated");
  expect(JSON.stringify(data)).not.toMatch(/password|session.token|accessToken/);
  const forged=await page.request.post("/api/auth/update-user",{headers:{origin:"http://127.0.0.1:3000"},data:{name:"Taylor Updated",role:"admin"}});
  expect(forged.status()).toBe(400);
  const crossOrigin=await page.request.post("/api/auth/update-user",{headers:{origin:"https://untrusted.example"},data:{name:"Changed"}});
  expect(crossOrigin.status()).toBe(403);
  expect((await page.request.get("/api/admin/access")).status()).toBe(403);
  await page.getByRole("button",{name:"Sign out",exact:true}).click();
  await page.goto("/forgot-password");
  await page.getByLabel("Email address",{exact:true}).fill(email);
  await page.getByRole("button",{name:"Send reset link"}).click();
  await expect(page.getByText("If an account uses that email, a reset link is on its way.")).toBeVisible();
  await page.goto(await inboxLink(request,email,"Reset your Rootnest password"));
  await page.getByLabel("New password",{exact:true}).fill(newPassword);
  await page.getByRole("button",{name:"Save new password"}).click();
  await expect(page.getByText("Your password is reset. You can sign in now.")).toBeVisible();
  await page.getByLabel("Email address",{exact:true}).fill(email);
  await page.getByLabel("Password",{exact:true}).fill(newPassword);
  await page.getByRole("button",{name:"Sign in",exact:true}).click();
  await expect(page.getByRole("heading",{name:"Your parent account"})).toBeVisible();
  await page.getByRole("button",{name:"Delete my account",exact:true}).click();
  await page.getByLabel("Current password",{exact:true}).fill("Incorrect password");
  await page.getByRole("checkbox",{name:/I understand this permanently/}).check();
  await page.getByRole("button",{name:"Permanently delete my account"}).click();
  await expect(page.getByText("That password doesn't match. Your account has not been deleted.")).toBeVisible();
  await page.getByLabel("Current password",{exact:true}).fill(newPassword);
  await page.getByRole("button",{name:"Permanently delete my account"}).click();
  await expect(page.getByRole("heading",{name:"Your account has been deleted"})).toBeVisible();
  expect((await page.request.get("/api/account/export")).status()).toBe(401);
});

test("account forms are accessible and offer useful recovery",async({page})=>{
  for(const path of ["/sign-in","/sign-up","/forgot-password","/reset-password","/verify-email"]) {
    await page.goto(path);
    await expect(page.locator("h1")).toBeVisible();
    expect((await new AxeBuilder({page}).withTags(["wcag2a","wcag2aa","wcag21aa","wcag22aa"]).analyze()).violations,path).toEqual([]);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  }
});
