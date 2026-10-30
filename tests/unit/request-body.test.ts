import { describe,expect,it } from "vitest";
import { boundedText } from "@/server/auth/request-body";
describe("bounded authentication input",()=>{
  it("bounds actual bytes even when content length is absent",async()=>{
    await expect(boundedText(new Request("http://localhost",{method:"POST",body:"x".repeat(20)}),10)).rejects.toMatchObject({status:413});
    expect(await boundedText(new Request("http://localhost",{method:"POST",body:'{"name":"Parent"}'}),100)).toBe('{"name":"Parent"}');
  });
  it("measures multibyte input in bytes",async()=>{
    await expect(boundedText(new Request("http://localhost",{method:"POST",body:"ééé"}),5)).rejects.toMatchObject({status:413});
  });
});
