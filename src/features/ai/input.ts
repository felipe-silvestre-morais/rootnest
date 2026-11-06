import {ContentError,uuidPattern,type LessonDocument} from '@/features/authoring/document';
import {refusedTopic,sanitizePrompt} from './sanitize';

export const activityStyles={
  'explain':'Explain',
  'explain-practise':'Explain, then practise',
  'hands-on':'Hands-on play and talk',
  'puzzle':'Puzzle or challenge',
  'colouring':'Colour, draw and talk',
  'quiz':'Quick quiz'
} as const;
export type ActivityStyle=keyof typeof activityStyles;
// Page 2 of a two-page lesson is one activity. The path planner prefers hands-on, then a quiz, then whichever fits best.
export const pageTwoActivities={'hands-on':'Hands-on','quiz':'Quiz','draw':'Draw','talk':'Talk','match':'Match','sort':'Sort','spot':'Spot and find','sequence':'Sequence','fill-in':'Fill in','colour':'Colour','count':'Count','hunt':'Hunt','make':'Make','act-out':'Act out','measure':'Measure'} as const;
export type PageTwoActivity=keyof typeof pageTwoActivities;
export type PageTwo={activity:PageTwoActivity;idea:string};
// The template adds its own full stop after the activity.
export const pageTwoText=(page:PageTwo)=>`${pageTwoActivities[page.activity]}: ${page.idea.trim().replace(/\.+$/,'')||'choose the activity that best practises page 1'}`;
// goal holds the creator's prompt. Without a pageCount the lesson has one page; older requests have no difficulty.
// pageOne says what page 1 covers; a two-page lesson has pageTwo, drawn from pageTwoBrief (the page 2 template).
// detailsBrief is the lesson-details template merged at request time, like brief.
export type GenerationInput={kind?:'lesson';topicId:string;ageMin:number;ageMax:number;pageCount?:1|2;goal:string;activityStyle:ActivityStyle;notes:string;difficulty?:Difficulty;brief?:string;detailsBrief?:string;pageTwoBrief?:string;pageOne?:string;pageTwo?:PageTwo;paperSize?:PaperSize;orientation?:Orientation;safetyRules?:string;rules?:PromptRules};
// A learning path request: one call plans lessonCount lessons, or as many as the topic needs when it is left out.
// brief is the path template merged at request time.
export type PathGenerationInput={kind:'path';topicId:string;ageMin:number;ageMax:number;lessonCount?:number;goal:string;notes:'';brief?:string;safetyRules?:string;rules?:PromptRules;coverTemplate?:string};
// A lesson from page images the admin uploads: the AI chooses the subject, topic, ages, difficulty and type, and
// writes every other field. The pipeline adds the chosen topicId and ages once the details are written.
export type UploadGenerationInput={kind:'upload';assetIds:string[];goal:string;notes:'';brief?:string;topicId?:string;ageMin?:number;ageMax?:number;safetyRules?:string;rules?:PromptRules};
// A redraw of one page of a lesson in Lesson Studio: goal is the admin's change request; assetId the page as it is now.
// The lesson's topic, ages, paper size and orientation are added when the request is made.
export type PageEditInput={kind:'page_edit';revisionId:string;page:number;assetId:string;goal:string;notes:'';topicId:string;ageMin:number;ageMax:number;paperSize:PaperSize;orientation:Orientation;safetyRules?:string;brief?:string;rules?:PromptRules};
// New lesson details from the lesson's current pages: goal holds the admin's optional notes. The lesson's own choices
// (topic, ages, difficulty, type) are kept; detailsBrief is the lesson-details template merged at request time.
export type DetailsRefreshInput={kind:'details_refresh';revisionId:string;assetIds:string[];goal:string;notes:'';topicId:string;ageMin:number;ageMax:number;difficulty:Difficulty;activityStyle:ActivityStyle;pageCount:1|2;detailsBrief?:string;safetyRules?:string;rules?:PromptRules};
// A new cover for a learning path: brief is the cover template merged with the path as it is when the request is made.
export type PathCoverInput={kind:'path_cover';pathRevisionId:string;goal:string;notes:'';brief?:string;safetyRules?:string};
// The rules Rootnest adds around the editable templates. Each request keeps the ones it used; older requests use the defaults.
export type PromptRules={page?:string;writing?:string;narration?:string;path?:string};
export const lessonCounts=[1,10] as const;
export const lessonCountText=(count?:number)=>count?String(count):`you choose, from ${lessonCounts[0]} to ${lessonCounts[1]}, as many as the topic needs`;
export const paperSizes=['A4','A3','A2','A1'] as const;export const orientations=['portrait','landscape'] as const;
type PaperSize=typeof paperSizes[number];type Orientation=typeof orientations[number];
type Difficulty=LessonDocument['difficulty'];

// The prompt template wraps the creator's prompt with their choices. brief keeps the merged text on each request.
export const promptFields={subject:'Subject',topic:'Topic',ageMin:'Youngest age',ageMax:'Oldest age',difficulty:'Difficulty',lessonType:'Lesson type',paperSize:'Paper size',orientation:'Orientation',prompt:"The creator's prompt"} as const;
export type PromptValues=Record<keyof typeof promptFields,string>;
// The lesson-details template also knows how many pages were drawn.
export const detailsFields={...promptFields,pageCount:'Number of pages'} as const;
export type DetailsValues=Record<keyof typeof detailsFields,string>;
// The page 2 template also knows the activity.
export const pageTwoFields={...promptFields,activity:'Page 2 activity'} as const;
export type PageTwoValues=Record<keyof typeof pageTwoFields,string>;
// The learning path template has no lesson-level choices, only how many lessons to plan.
export const pathFields={subject:'Subject',topic:'Topic',ageMin:'Youngest age',ageMax:'Oldest age',lessonCount:'Number of lessons',prompt:"The creator's prompt"} as const;
export type PathValues=Record<keyof typeof pathFields,string>;
// Stands in for {prompt} when the creator adds no details.
export const noDetails='No extra details.';
// The safety rules sent with every text and image call. An admin can edit them on the AI pilot page; safetyRules keeps
// the text on each request. Rootnest always wraps them with a heading and the lines that keep request text as data.
export const defaultSafetyRules=`- The audience is children aged 3 to 13 learning with a parent. Everything must be suitable for the youngest age requested.
- Never include violence, weapons, blood, injury, frightening or horror imagery, sexual or romantic content, nudity, hate or stereotypes, self-harm, drugs, alcohol, tobacco, gambling, crime or dangerous stunts.
- Never depict or name real or identifiable people, children's names, faces resembling real people, personal data, addresses, schools, brands, logos, trademarks, copyrighted or franchise characters, websites, QR codes or watermarks.
- Never encourage a child to keep secrets from trusted adults, meet or message strangers, or share personal details.
- Activities must be physically safe for a child supervised by a parent: no sharp tools, heat, chemicals, small swallowable objects for under-5s, climbing or water hazards.
- Depict people inclusively and respectfully across cultures, abilities and family types, without political or commercial messaging.
- Faith and religious content, such as Bible stories, is welcome when the request asks for it. Present it warmly and respectfully, as the request describes it.
- Prefer accuracy to invention. Do not invent facts, statistics, quotations or sources. Keep claims simple and verifiable.
- Real school topics such as history, conflict, the human body, puberty, illness, loss, food chains and personal safety are welcome when taught factually and gently for the youngest age. Mention them without graphic detail; do not refuse them.`;
export function validateSafetyRules(value:unknown){return field(value,4000,'Safety rules',20);}
export const defaultPromptTemplate=`Create a richly illustrated lesson page about {topic} ({subject}), in {paperSize} {orientation} orientation, for children aged {ageMin} to {ageMax}. The lesson type is {lessonType} and the difficulty {difficulty}.

Layout:
- A compact header across the top, no more than one tenth of the page: the lesson's title in big, playful letters and one short line saying what the child will learn. Nothing else goes in the header.
- Below it, a grid of 5–7 panels (6 is ideal) in two columns on a portrait page or three on a landscape page. The panels are of similar size, each with its own colour and a numbered heading that asks a short question, such as "1. What is a volcano?". A narrow strip of 3–4 fun facts, each a small picture and one line, may close the page.
- Each panel teaches one point. Together they go from the basic definition to the most interesting ideas. If the request lists what the page covers, give each point its own panel, in that order.

How each panel teaches. Use a different way in each panel, whichever suits its point best:
- a short definition beside a clear picture;
- a labelled diagram, with labels and arrows pointing at its parts;
- numbered steps that show how something happens;
- 2–4 kinds side by side, each with a picture and one line;
- 2–3 key words, each with a small picture and a one-line meaning;
- a map, or a picture of where or when.

Text is short lines, 3–15 words each, never paragraphs. It sits right beside what it describes, with labels and arrows pointing at the picture. A friendly guide character may point things out in a panel or two, but only when it helps.

Fill every panel with teaching: pictures that explain, labels and facts. Leave no large decorative areas, empty banners or pictures that teach nothing. The page should teach a lot at a glance, like a page from an illustrated children's encyclopedia, not a plain worksheet.

Use a premium children's picture-book illustration style: vibrant colours, bold clean outlines, soft pastel backgrounds, playful rounded headings and clear, correctly spelled text. Keep every fact accurate and suitable for the youngest age.`;
export const defaultPageTwoTemplate=`Create page 2 of a {lessonType} lesson about {topic}, {subject}, for children aged {ageMin} to {ageMax} in {paperSize} {orientation} orientation, at the {difficulty} level.

This page is one activity that helps the child practise and remember what page 1 taught. Activity: {activity}.

Use the same premium children's picture-book illustration style, colours and characters as page 1. Keep the header compact, no more than one tenth of the page: a short, friendly heading for the activity. Then give a few clear numbered steps or prompts that a parent can read aloud. Keep words few and large, and leave big, clear spaces to draw, write, tick, circle or build.

Every question or task must be answerable from page 1. Do not repeat page 1's teaching sections.`;
export const uploadFields={pageCount:'Number of pages',prompt:"The creator's notes"} as const;
export type UploadValues=Record<keyof typeof uploadFields,string>;
// Shorter than the generated-lesson details: a parent reads these beside pages that already say a lot.
export const uploadLengthGuide={title:{words:[4,12]},summary:{words:[25,60]},objectives:{items:[3,6],words:[6,20]},prerequisites:{items:[1,3],words:[5,18]},tags:{items:[4,8],words:[1,3]},pages:{words:[8,25]},parentGuidance:{words:[40,110]},answers:{items:[4,6],words:[4,25]},narration:{words:[250,450]}} as const;
export const defaultUploadTemplate=`Attached are the {pageCount} finished, printable page image(s) of a Rootnest lesson that an editor uploaded. Write every detail Rootnest needs to publish it. The editor's notes: {prompt}

Read the pages to learn what the lesson teaches. Use only what the pages teach. Never invent facts that are not there.

Choose from the lists you are given:
- Subject and topic: the subject id that fits best, and the title of an existing topic in that subject. Only if none fits, give a short new topic title (2–4 words).
- Ages: the youngest and oldest age (3–13) the pages suit. Use any age printed on the pages as a guide.
- Difficulty: introductory, developing or challenging. Use any level printed on the pages as a guide.
- Lesson type: the one that best matches what the child does on the pages.

Write in warm, plain English for a busy parent. Keep everything short.
- Title: 4–12 words, clear and inviting.
- Summary: 2–3 sentences, 25–60 words. Invite families to open the lesson: make the topic sound exciting and say what the child will discover and enjoy. Never describe the pages or how many there are.
- Learning goals: 3–6, 6–20 words each, each starting with a verb a parent can check.
- What to know first: 1–3 short points.
- Tags: 4–8 lowercase search words, 1–3 words each.
- Page descriptions: one sentence for each page, 8–25 words, giving the general idea of what it teaches.
- Parent guidance: 40–110 words, laid out in short lines. First line: "Time: …. You need: …." Then 3–4 lines starting with "• ", each one simple step, including safety if there is any. Last line: "Tip: …".
- Answers and discussion notes: 4–6 simple questions a parent can ask in conversation about what the child learned, not a quiz. Each is the question followed by a very short answer, such as "What is lava? Melted rock from inside a volcano."
- Minutes: a realistic time for a parent and child together.
- Facts to check: every factual claim printed on the pages, with how sure you are that it is correct.`;
// How long each lesson detail should be. The model is asked for these; Rootnest counts afterwards.
export const lengthGuide={title:{words:[6,14]},summary:{words:[25,60]},objectives:{items:[3,5],words:[6,20]},prerequisites:{items:[1,3],words:[5,20]},tags:{items:[4,8],words:[1,3]},pages:{words:[8,25]},parentGuidance:{words:[40,110]},answers:{items:[4,6],words:[4,25]},narration:{words:[250,450]}} as const;
export const defaultDetailsTemplate=`You are writing the lesson details for a finished Rootnest lesson. Attached are the {pageCount} printable page image(s) of a {lessonType} lesson about {topic} ({subject}) for children aged {ageMin} to {ageMax}, at the {difficulty} level. The creator asked for: {prompt}

Read the pages to learn what the lesson teaches. Use only what the pages teach. Never invent facts that are not there.

Write for a busy parent. Use warm, plain English with no jargon. Keep every field short and easy to scan.

- Title: 6–14 words. Clear and inviting, and it names what the child will learn.
- Summary: 2–3 sentences, 25–60 words. Invite families to open the lesson: make the topic sound exciting and say what the child will discover and enjoy. Never describe the pages or how many there are.
- Learning goals: 3–5 goals, 6–20 words each. Each starts with a verb a parent can check, such as "Name…", "Count…" or "Explain…".
- What to know first: 1–3 points, 5–20 words each. Skills or ideas the child should already have.
- Tags: 4–8 short lowercase search words, 1–3 words each.
- Page descriptions: one sentence for each page, 8–25 words, giving the general idea of what it teaches, such as "The eight planets of our Solar System and how they travel around the Sun."
- Parent guidance: 40–110 words, laid out in short lines. First line: "Time: …. You need: …." Then 3–4 lines starting with "• ", each one simple step for teaching the lesson. Last line: "Tip: …" with one way to enjoy the topic further.
- Answers and discussion notes: 4–6 simple questions a parent can ask in conversation to talk about what the child learned. This is a friendly chat, not a quiz. Each item is the question followed by a very short answer, such as "What does the Sun give us? Light and warmth."
- Minutes: a realistic estimate of the time a parent and child need together, including setup and talk.
- Facts to check: every factual claim printed on the pages, each with how sure you are that it is correct.`;
export const pathLengthGuide={title:{words:[4,10]},summary:{words:[40,80]},goal:{words:[15,30]},prerequisites:{items:[1,4],words:[10,25]},tags:{items:[3,6],words:[1,3]},lessonTitle:{words:[4,10]},lessonDescription:{words:[30,60]},pageOne:{items:[5,7],words:[3,20]},pageTwoIdea:{words:[8,40]}} as const;
export const defaultPathTemplate=`Plan a learning path about {topic} ({subject}) for children aged {ageMin} to {ageMax}, learning at home with a parent. Number of lessons: {lessonCount}.

Each lesson will become one or two illustrated printable pages that a parent and child use together in about 15–30 minutes. Order the lessons so each one builds on the last: start with the simplest idea and finish with the most challenging. Cover the most important ideas of the topic, with no two lessons teaching the same thing. Every lesson must suit the youngest age in the range.

Give every lesson the same, right amount to teach: one main idea, explained through 5–7 points. If an idea needs more than 7 points, split it into two lessons; if it has fewer than 5, join it with the next idea or add examples.

Write in warm, plain English with no jargon.

- Path title: 4–10 words. Clear and inviting, and it names what the child will learn.
- Path summary: 2–4 sentences, 40–80 words. What the path covers and what the child can do by the end.
- Learning goal: one sentence, 15–30 words, starting with a verb a parent can check, such as "Name…", "Count…" or "Explain…".
- Before you begin: 1–4 points, 10–25 words each. Skills the child should already have, or simple safe things the parent should gather before the first lesson.
- Tags: 3–6 short lowercase search words, 1–3 words each.
- For each lesson:
  - Title: 4–10 words. It names the one idea the lesson teaches.
  - Description: 2–3 sentences, 30–60 words. What the child learns, what the pages could show, and what the child does with the parent. The lesson is created from this description, so be specific.
  - Lesson type: mostly Explain or Explain and practise, with Hands-on, Puzzle or Colour, draw and talk now and then. With two or more lessons, the last one is a Quick quiz: a short recap of the path, then questions that check what the child learned.
  - Difficulty: rising gently from the first lesson to the last.
  - Pages: 1 or 2. Page 1 covers: 5–7 short points, 3–20 words each, naming the ideas page 1 teaches and what shows each one. Add page 2 when an activity helps the child practise page 1: prefer hands-on (building or making something with safe things from home), then a quiz, then whichever activity fits best. Describe it in one or two sentences, 8–40 words.

More details:
{prompt}`;
// The rules added to every page image and redraw, after the template. Pages are never labelled with their number or ages.
export const defaultPageRules=`- Spell every word correctly and keep it large enough to read when printed.
- Keep important content inside the page.
- Never write a page number, "Page 1", "Page 2", "1 of 2", the children's ages, an age range, a grade or a level anywhere on the page. The ages only guide the style and difficulty.
- Never write the lesson's number or place in a series ("Lesson 3", "3 of 8"), the name of a learning path or course, or a badge naming the subject, lesson type or difficulty. The page shows only the lesson's title and what it teaches.
- Keep the header compact, no more than one tenth of the page, and give the rest to teaching.
- No logos, website addresses, QR codes, signatures or watermarks.`;
// How the lesson details read, whatever the details template says: families see the summary first, and parents scan the rest.
export const defaultWritingRules=`- Use only what the pages teach. If the pages are unsuitable for children, set safety.appropriate=false and explain in safety.concerns.
- The summary invites families to open the lesson. Never write "page", "this two-page lesson", "the first page" or describe the layout in the summary or the page descriptions.
- Each page description is one sentence with the general idea of what that page teaches, without its layout, colours or a list of everything on it, and without "Page 1" or "Page 2".
- parentGuidance is short lines separated by line breaks: "Time: … You need: …", then 3–4 lines starting with "• ", then "Tip: …". No long paragraphs.
- Each answer is one simple conversation question followed by its very short answer, such as "Which planet do we live on? Earth." Never write answer keys, letters, numbering or instructions for exercises.
- Tags are lowercase letters, numbers and spaces only.`;
// The read-aloud script is spoken by ElevenLabs (Eleven v3), which reads audio tags in square brackets as delivery cues.
export const defaultNarrationRules=`- narration is a read-aloud script: a warm, friendly teacher talking straight to the child ("you") and teaching the topic, while a parent listens along. Teach the ideas and facts the pages teach, in a natural order, as if telling a story or chatting: explain, give a simple example from everyday life, ask the child one or two simple questions and leave a moment to answer, and end with a cheerful goodbye. About 250 to 450 words (two to three minutes aloud).
- The script teaches the content, never the pages. Never mention pages, pictures, boxes, sections, captions, headings, the layout, the worksheet or its activities, and never say "look at", "on the page", "turn the page" or "the quiz". The child should be able to learn from it with their eyes closed.
- Write it to be spoken: short sentences and plain words for the ages. No lists, headings, emoji, markdown or links.
- Shape the delivery with ElevenLabs audio tags in square brackets, placed just before the words they change. Use tags for emotion and delivery, such as [warmly], [excited], [curious], [playful], [softly], [whispers], [cheerfully], [calm], and for small human sounds, such as [laughs], [giggles], [chuckles], [sighs], [gasps], [hums], [clears throat]. Use [pause] or an ellipsis (...) for a breath or a moment to think, and CAPITALS on a single word for emphasis.
- Use tags with care: about one every two or three sentences, never two in a row, and only tags for voices and sounds. Never use tags for actions or scenery, such as [smiles], [points], [music] or [standing], because they would be read aloud. No sound effects, accents, shouting, crying, sarcasm or anything frightening.`;
// How the path planner fills each field, whatever the learning path template says.
export const defaultPathRules=`- Each lesson must be teachable with one or two printable illustrated pages and a parent. Plan lessons only: do not write the lessons themselves.
- Each lesson teaches one main idea through 5–7 points, listed in pageOneCovers. That fills one page and 15–30 minutes with a parent: not too much and not too little. Split an idea that needs more than 7 points into two lessons; join an idea with fewer than 5 points to the next one, or give it more examples.
- If the topic cannot be taught safely to these ages, set safety.appropriate=false and explain in safety.concerns.
- Fill in every field. Tags are lowercase letters, numbers and spaces only.
- Give each lesson a lessonType: ${Object.entries(activityStyles).map(([id,label])=>`${id} (${label})`).join(', ')}. Most lessons are explain or explain-practise; use hands-on, puzzle or colouring now and then where the idea suits it.
- When the path has two or more lessons, the last lesson is a quiz: a short recap of the whole path, then questions that check what the child has learned. Its description says both. Use quiz for no other lesson.
- Give each lesson a difficulty (introductory, developing or challenging) that suits the ages and rises gently along the path.
- Give each lesson a paperSize (A4 unless a large poster-style page truly helps, then A3) and an orientation (portrait unless a wide scene or table suits landscape).
- Plan each lesson's pages. Page 1 teaches: pageOneCovers lists the ideas it covers and what shows each one, without numbering or counting sections (the page layout decides those).
- Set pages=2 when an activity on its own page would help the child practise and remember page 1; otherwise pages=1, pageTwoActivity="none" and pageTwoIdea="". The final recap quiz and lessons that only explain have one page.
- For page 2, prefer hands-on: the child builds or makes something with safe things from home. If hands-on does not suit the topic, use quiz. If a quiz does not suit it either, choose the activity that fits best: ${Object.entries(pageTwoActivities).map(([id,label])=>`${id} (${label})`).join(', ')}. Mazes and crosswords are not allowed.
- pageTwoIdea says exactly what the child does on page 2, in one or two sentences.`;
// A redraw: the image model edits the current page, changing only what the admin asked for.
export const editFields={page:'Page number',paperSize:'Paper size',orientation:'Orientation',ageMin:'Youngest age',ageMax:'Oldest age'} as const;
export type EditValues=Record<keyof typeof editFields,string>;
export const defaultEditTemplate=`The attached image is page {page} of a printable {paperSize} {orientation} Rootnest lesson for children aged {ageMin}–{ageMax} learning with a parent.
Edit this page as the editor asks below. Keep everything else exactly as it is: the layout, style, colours, characters, pictures and every word that does not need to change. Keep the whole page inside the image.`;
// A learning path cover, drawn once the path is planned or when an admin asks for a new one. It never has words in it.
export const coverFields={title:'Path title',subject:'Subject',topic:'Topic',ageMin:'Youngest age',ageMax:'Oldest age',summary:'Path summary',goal:'Learning goal',lessons:'Lesson titles',prompt:"The admin's notes"} as const;
export type CoverValues=Record<keyof typeof coverFields,string>;
export const defaultCoverTemplate=`Draw the cover picture for a learning path called "{title}", about {topic} ({subject}).

What the path teaches: {summary}
Learning goal: {goal}
Its lessons: {lessons}
Notes: {prompt}

The picture is only about what the path teaches. Show one rich scene of the topic itself: the animals, places, objects and events from its lessons, as the heroes of the picture. Do not show a parent, a child, a family, a teacher or anyone learning or reading. Show people only when people are part of the topic itself, such as a history or community topic, and then only the people of that topic.

The path is for ages {ageMin}–{ageMax}: use that only to choose a style they will enjoy. Use a premium children's picture-book illustration style: vibrant colours, soft pastel backgrounds, bold clean outlines and charming detail. Fill the whole wide picture from edge to edge, with the main subject near the middle, so it still reads when it is cropped into a small card.`;
// One pass, so braces inside the creator's own words are left alone.
// A page template filled in. {prompt} is optional in page templates: when a lesson still brings a description (a lesson
// a learning path planned) and the template has no {prompt}, the description is added at the end.
export function fillPageTemplate(template:string,values:PromptValues|PageTwoValues){
  const filled=fillPrompt(template,values),own=!!values.prompt&&values.prompt!==noDetails;
  return own&&!template.includes('{prompt}')?`${filled}\n\nAbout this lesson:\n${values.prompt}`:filled;
}
export function fillPrompt(template:string,values:PromptValues|DetailsValues|PathValues|PageTwoValues|UploadValues|EditValues|CoverValues){return template.replace(/\{(\w+)\}/g,(match,key:string)=>key in values?values[key as keyof typeof values]:match);}
function knownFields(template:string,fields:object){const unknown=[...template.matchAll(/\{(\w+)\}/g)].map(match=>match[1]).find(key=>!(key in fields));if(unknown) throw new ContentError(`The prompt template has an unknown field: {${unknown}}.`);return template;}
export function validatePromptTemplate(value:unknown){
  return knownFields(field(value,4000,'Prompt template',8),promptFields);
}
export function validatePageTwoTemplate(value:unknown){
  const template=knownFields(field(value,4000,'Page 2 template',8),pageTwoFields);
  if(!template.includes('{activity}')) throw new ContentError('Keep {activity} in the template so the activity is included.');
  return template;
}
export function validateUploadTemplate(value:unknown){return knownFields(field(value,4000,'Lesson from pages template',8),uploadFields);}
export function validateDetailsTemplate(value:unknown){return knownFields(field(value,4000,'Lesson details template',8),detailsFields);}
export function validateEditTemplate(value:unknown){return knownFields(field(value,4000,'Redraw prompt',8),editFields);}
export function validateCoverTemplate(value:unknown){return knownFields(field(value,4000,'Path cover prompt',8),coverFields);}
export function validatePageRules(value:unknown){return field(value,4000,'Page image rules',20);}
export function validateWritingRules(value:unknown){return field(value,4000,'Lesson writing rules',20);}
export function validateNarrationRules(value:unknown){return field(value,4000,'Read-aloud rules',20);}
export function validatePathRules(value:unknown){return field(value,4000,'Path planner rules',20);}
export function validateCoverNotes(value:unknown){const notes=field(sanitizePrompt(String(value??'')),600,'Notes for the cover');checkWords(notes,'learning path');return notes;}
export function validatePathTemplate(value:unknown){
  const template=knownFields(field(value,4000,'Learning path template',8),pathFields);
  if(!template.includes('{prompt}')) throw new ContentError("Keep {prompt} in the template so the creator's words are included.");
  return template;
}

// Free text must not carry personal data: the pilot never sends child identity to a provider.
const personal:[RegExp,string][]=[
  [/[^\s@]+@[^\s@]+\.[^\s@]+/,'an email address'],
  [/(?:\+|\b)\d[\d\s().-]{7,}\d\b/,'a phone number'],
  [/\bhttps?:\/\/|\bwww\./i,'a web link']
];
export function personalDataIn(text:string){return personal.filter(([pattern])=>pattern.test(text)).map(([,label])=>label);}

function field(value:unknown,max:number,label:string,min=0){
  if(typeof value!=='string'||value.trim().length<min||value.length>max||/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(value)) throw new ContentError(`${label}: use ${min?`${min}–`:'up to '}${max} characters.`);
  return value.trim();
}
export function validateGenerationInput(input:unknown):GenerationInput&{subjectId?:string;newTopic?:string;plannedLessonId?:string}{
  if(!input||typeof input!=='object'||Array.isArray(input)) throw new ContentError('Check the lesson request and try again.');
  const v=input as Record<string,unknown>;
  if(Object.keys(v).some(key=>!['topicId','subjectId','newTopic','ageMin','ageMax','pageCount','goal','activityStyle','notes','difficulty','paperSize','orientation','plannedLessonId','pageOne','pageTwo'].includes(key))) throw new ContentError('Check the lesson request and try again.');
  const newTopic=field(v.newTopic??'',80,'Topic');
  if(newTopic?typeof v.subjectId!=='string'||!/^[a-z0-9][a-z0-9-]{0,62}$/.test(v.subjectId):typeof v.topicId!=='string'||!uuidPattern.test(v.topicId)) throw new ContentError('Choose a subject and topic.');
  const {ageMin,ageMax}=ages(v);
  if(v.plannedLessonId!==undefined&&(typeof v.plannedLessonId!=='string'||!uuidPattern.test(v.plannedLessonId))) throw new ContentError('This planned lesson could not be found.');
  if(v.pageCount!==undefined&&v.pageCount!==1&&v.pageCount!==2) throw new ContentError('Choose one or two pages.');
  if(v.difficulty!==undefined&&!['introductory','developing','challenging'].includes(String(v.difficulty))) throw new ContentError('Choose a difficulty.');
  if(v.paperSize!==undefined&&!paperSizes.includes(v.paperSize as PaperSize)) throw new ContentError('Choose a paper size.');
  if(v.orientation!==undefined&&!orientations.includes(v.orientation as Orientation)) throw new ContentError('Choose an orientation.');
  if(typeof v.activityStyle!=='string'||!(v.activityStyle in activityStyles)) throw new ContentError('Choose a lesson type.');
  const goal=field(sanitizePrompt(String(v.goal??'')),2000,'More details'),notes=sanitizePrompt(field(v.notes??'',600,'Notes')),pageOne=field(sanitizePrompt(String(v.pageOne??'')),1200,'Page 1 covers');
  // A two-page lesson needs an activity for page 2; one that only explains has no exercises, so it keeps one page.
  let pageTwo:PageTwo|undefined;
  if(v.pageCount===2){const p=(v.pageTwo??{activity:'hands-on',idea:''}) as Record<string,unknown>;
    if(!p||typeof p!=='object'||Object.keys(p).some(key=>!['activity','idea'].includes(key))||!(String(p.activity) in pageTwoActivities)) throw new ContentError('Choose a page 2 activity.');
    pageTwo={activity:p.activity as PageTwoActivity,idea:field(sanitizePrompt(String(p.idea??'')),600,'Page 2 activity idea')};
    if(v.activityStyle==='explain') throw new ContentError('A lesson that only explains has one page. Choose another lesson type for two pages.');}
  else if(v.pageTwo!==undefined) throw new ContentError('Only a two-page lesson has a page 2 activity.');
  checkWords(`${newTopic}\n${goal}\n${notes}\n${pageOne}\n${pageTwo?.idea??''}`,'lesson');
  return {...(v.plannedLessonId?{plannedLessonId:v.plannedLessonId as string}:{}),topicId:newTopic?'':String(v.topicId),...(newTopic?{subjectId:String(v.subjectId),newTopic}:{}),ageMin,ageMax,...(v.pageCount?{pageCount:v.pageCount as 1|2}:{}),goal,activityStyle:v.activityStyle as ActivityStyle,notes,...(v.difficulty?{difficulty:v.difficulty as Difficulty}:{}),...(v.paperSize?{paperSize:v.paperSize as PaperSize}:{}),...(v.orientation?{orientation:v.orientation as Orientation}:{}),...(pageOne?{pageOne}:{}),...(pageTwo?{pageTwo}:{})};
}
function ages(v:Record<string,unknown>){
  const ageMin=Number(v.ageMin),ageMax=Number(v.ageMax);
  if(!Number.isInteger(ageMin)||!Number.isInteger(ageMax)||ageMin<3||ageMax>13||ageMin>ageMax) throw new ContentError('Choose an age range between 3 and 13, youngest first.');
  return {ageMin,ageMax};
}
function checkWords(text:string,what:string){
  const refused=refusedTopic(text);
  if(refused) throw new ContentError(`This can't be used for a children's ${what} because it asks for ${refused}. Please describe it another way.`);
  const found=personalDataIn(text);
  if(found.length) throw new ContentError(`Remove ${found.join(' and ')} from the request. Never include a child's personal details.`);
}
function topicChoice(v:Record<string,unknown>){
  const newTopic=field(v.newTopic??'',80,'Topic');
  if(newTopic?typeof v.subjectId!=='string'||!/^[a-z0-9][a-z0-9-]{0,62}$/.test(v.subjectId):typeof v.topicId!=='string'||!uuidPattern.test(v.topicId)) throw new ContentError('Choose a subject and topic.');
  return newTopic;
}
export function validatePathGenerationInput(input:unknown):PathGenerationInput&{subjectId?:string;newTopic?:string}{
  if(!input||typeof input!=='object'||Array.isArray(input)) throw new ContentError('Check the path request and try again.');
  const v=input as Record<string,unknown>;
  if(v.kind!=='path'||Object.keys(v).some(key=>!['kind','topicId','subjectId','newTopic','ageMin','ageMax','lessonCount','goal'].includes(key))) throw new ContentError('Check the path request and try again.');
  const newTopic=topicChoice(v),{ageMin,ageMax}=ages(v),lessonCount=v.lessonCount===undefined?undefined:Number(v.lessonCount);
  if(lessonCount!==undefined&&(!Number.isInteger(lessonCount)||lessonCount<lessonCounts[0]||lessonCount>lessonCounts[1])) throw new ContentError(`Choose ${lessonCounts[0]}–${lessonCounts[1]} lessons.`);
  const goal=field(sanitizePrompt(String(v.goal??'')),2000,'More details');
  checkWords(`${newTopic}\n${goal}`,'learning path');
  return {kind:'path',topicId:newTopic?'':String(v.topicId),...(newTopic?{subjectId:String(v.subjectId),newTopic}:{}),ageMin,ageMax,...(lessonCount?{lessonCount}:{}),goal,notes:''};
}
export function validateUploadGenerationInput(input:unknown):UploadGenerationInput{
  if(!input||typeof input!=='object'||Array.isArray(input)) throw new ContentError('Check the lesson pages and try again.');
  const v=input as Record<string,unknown>;
  if(v.kind!=='upload'||Object.keys(v).some(key=>!['kind','assetIds','goal'].includes(key))) throw new ContentError('Check the lesson pages and try again.');
  if(!Array.isArray(v.assetIds)||v.assetIds.length<1||v.assetIds.length>2||v.assetIds.some(id=>typeof id!=='string'||!uuidPattern.test(id))||new Set(v.assetIds).size!==v.assetIds.length) throw new ContentError('Upload one or two different page images.');
  const goal=field(sanitizePrompt(String(v.goal??'')),1200,'Notes for the AI');
  checkWords(goal,'lesson');
  return {kind:'upload',assetIds:v.assetIds as string[],goal,notes:''};
}
export function validatePageEditInput(input:unknown){
  if(!input||typeof input!=='object'||Array.isArray(input)) throw new ContentError('Check the change request and try again.');
  const v=input as Record<string,unknown>;
  if(Object.keys(v).some(key=>!['assetId','change'].includes(key))) throw new ContentError('Check the change request and try again.');
  if(typeof v.assetId!=='string'||!uuidPattern.test(v.assetId)) throw new ContentError('This page has no image to redraw.');
  const change=field(sanitizePrompt(String(v.change??'')),1000,'What should change',3);
  checkWords(change,'lesson');
  return {assetId:v.assetId,change};
}
export function validateDetailsRefreshInput(input:unknown){
  if(!input||typeof input!=='object'||Array.isArray(input)) throw new ContentError('Check the request and try again.');
  const v=input as Record<string,unknown>;
  if(Object.keys(v).some(key=>!['assetIds','notes'].includes(key))) throw new ContentError('Check the request and try again.');
  if(!Array.isArray(v.assetIds)||v.assetIds.length<1||v.assetIds.length>2||v.assetIds.some(id=>typeof id!=='string'||!uuidPattern.test(id))||new Set(v.assetIds).size!==v.assetIds.length) throw new ContentError('Add an image to every page first.');
  const notes=field(sanitizePrompt(String(v.notes??'')),1200,'Notes for the AI');
  checkWords(notes,'lesson');
  return {assetIds:v.assetIds as string[],notes};
}
