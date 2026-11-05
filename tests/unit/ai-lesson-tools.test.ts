import sharp from 'sharp';
import {describe,expect,it} from 'vitest';
import {readAiConfig} from '@/config/ai';
import {validateDetailsRefreshInput,validatePageEditInput,type PageEditInput} from '@/features/ai/input';
import {createFakeProvider} from '@/server/ai/fake';
import {createOpenAiProvider} from '@/server/ai/openai';
import {estimateEdit,estimateImage} from '@/server/ai/pricing';
import {SAFETY_PROMPT,editPrompt,editReviewerUser} from '@/server/ai/prompts';
import {lessonToolCosts} from '@/server/ai/lesson-tools';

const asset='4a3c9d2f-5e6b-4c7d-9e8f-0a1b2c3d4e5f';
const input:PageEditInput={kind:'page_edit',revisionId:'3f2b8c1e-4d5a-4b6c-8d7e-9f0a1b2c3d4e',page:2,assetId:asset,goal:'Add one more apple.',notes:'',topicId:'',ageMin:6,ageMax:9,paperSize:'A4',orientation:'landscape'};

describe('AI page redraw and details refresh',()=>{
  it('checks the change request and the pages',()=>{
    expect(validatePageEditInput({assetId:asset,change:'  Make the title bigger. '})).toEqual({assetId:asset,change:'Make the title bigger.'});
    expect(()=>validatePageEditInput({assetId:asset,change:'no'})).toThrow(/What should change/);
    expect(()=>validatePageEditInput({assetId:'x',change:'Bigger title'})).toThrow(/no image/);
    expect(()=>validatePageEditInput({assetId:asset,change:'Add a link to www.example.com'})).toThrow(/web link/);
    expect(()=>validatePageEditInput({assetId:asset,change:'Bigger title',page:1})).toThrow(/Check the change request/);
    expect(validateDetailsRefreshInput({assetIds:[asset]})).toEqual({assetIds:[asset],notes:''});
    expect(()=>validateDetailsRefreshInput({assetIds:[asset,asset]})).toThrow(/every page/);
  });
  it('asks the image model to change only what was asked, under the safety rules',()=>{
    const prompt=editPrompt(input);
    expect(prompt.startsWith(SAFETY_PROMPT)).toBe(true);expect(prompt).toContain('page 2');expect(prompt).toContain('A4 landscape');
    expect(prompt).toContain('<<CHANGE>>\nAdd one more apple.\n<<END CHANGE>>');expect(prompt).toMatch(/Keep everything else exactly as it is/);
    expect(editReviewerUser(input)).toMatch(/check that the change was made/);
  });
  it('prices an edit above a new image, since it also reads the page, and the fake provider is free',()=>{
    const live=readAiConfig({APP_ENV:'production',AI_PROVIDER:'openai',OPENAI_API_KEY:'key',AI_PILOT_ENABLED:'true'});
    const price=live.prices[live.models.image];
    expect(estimateEdit(price,'x',live.imageQuality)).toBeGreaterThan(estimateImage(price,'x',live.imageQuality));
    const costs=lessonToolCosts(live);
    expect(costs.redraw).toBeGreaterThan(0);expect(costs.details).toBeGreaterThan(0);
    expect(lessonToolCosts(readAiConfig({APP_ENV:'development',AI_PROVIDER:'fake'}))).toEqual({redraw:0,details:0});
  });
  it('sends the page to the OpenAI edit endpoint as a file, and the fake provider marks its redraw',async()=>{
    const page=await sharp({create:{width:300,height:200,channels:3,background:'#fff'}}).png().toBuffer();
    let sent:{url:string;body:unknown}|undefined;
    const provider=createOpenAiProvider({apiKey:'key',baseUrl:'https://api.test/v1',timeoutMs:1000,fetch:(async(url:string,init:RequestInit)=>{sent={url,body:init.body};
      return new Response(JSON.stringify({data:[{b64_json:page.toString('base64')}],usage:{input_tokens:900,output_tokens:1500,input_tokens_details:{text_tokens:100,image_tokens:800}}}),{status:200});}) as typeof fetch});
    const result=await provider.editImage({model:'gpt-image-2',prompt:'Bigger title',size:'1536x1024',quality:'medium',image:page});
    expect(sent?.url).toBe('https://api.test/v1/images/edits');
    const form=sent?.body as FormData;
    expect(form.get('prompt')).toBe('Bigger title');expect(form.get('model')).toBe('gpt-image-2');expect((form.get('image') as Blob).size).toBe(page.length);
    expect(result.usage).toMatchObject({textIn:100,imageIn:800,imageOut:1500});
    const fake=await createFakeProvider().editImage({model:'fake',prompt:'Bigger title',size:'1536x1024',quality:'medium',image:page});
    expect(await sharp(fake.bytes).metadata()).toMatchObject({width:300,height:200,format:'png'});
    expect(fake.bytes.equals(page)).toBe(false);
  });
});
