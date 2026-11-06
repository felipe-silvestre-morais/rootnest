// The subject illustration library. subject.icon stores one of these keys
// (older subjects store their id, such as "maths", which matches case-insensitively).
export const illustrations={
  all:'Stars and shapes (general)',Maths:'Counting beads',Geography:'Globe',History:'Hourglass',Art:'Paint palette',Bible:'Open book',Music:'Music notes',Science:'Flask',
  Astronomy:'Planet and stars',Nature:'Leaf and flower',Languages:'Speech bubbles',Computing:'Laptop',Sport:'Ball',Cooking:'Cooking pot',Building:'Building blocks',Wellbeing:'Heart',
  Letters:'Letter tiles',Writing:'Pencil and paper',Health:'Apple',Cultures:'Bunting and home',Skills:'Toolbox',
} as const;
export type ArtKey=keyof typeof illustrations;
export const artKeys=Object.keys(illustrations) as ArtKey[];
const match=(value:string|null|undefined)=>value?artKeys.find(key=>key.toLowerCase()===value.trim().toLowerCase()):undefined;
// The chosen illustration first, then one named like the subject, then the general one.
export function artFor(name:string,icon?:string|null):ArtKey{return match(icon)??match(name)??'all';}
export function illustrationKey(value:unknown):ArtKey{const key=typeof value==='string'?match(value):undefined;if(!key)throw new Error('unknown illustration');return key;}
