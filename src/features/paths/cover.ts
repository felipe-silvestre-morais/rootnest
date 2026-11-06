// A path cover's address. It carries the cover's id, so a new cover is a new address.
export const pathCoverSrc=(revisionId:string,assetId:string,size:'card'|'full'='card')=>`/api/paths/${revisionId}/cover?v=${assetId.slice(0,8)}${size==='full'?'&size=full':''}`;
