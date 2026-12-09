import '../extension/core.js';

export const recommendationSchema = {
  type:'object', additionalProperties:false, required:['id','criteria'],
  properties:{
    id:{type:'string'},
    criteria:{type:'array',items:{type:'string',enum:Compare.reasons}}
  }
};

export function buildRecommendation(choice, offers) {
  const selected = offers.find(offer => offer.id === choice?.id);
  if (!selected || !Array.isArray(choice.criteria) || choice.criteria.length > Compare.reasons.length ||
      !choice.criteria.every(field => Compare.reasons.includes(field))) return null;
  const fields = [...new Set(['price','sellerRating',...choice.criteria])];
  const facts = fields.filter(field => selected[field] != null).map(field => {
    const source = selected[field];
    return typeof source === 'object' ? {field,value:source.value,scale:source.scale} : {field,value:source,scale:null};
  });
  const output = {id:selected.id,facts,missingData:Compare.reasons.some(field => selected[field] == null)};
  return Compare.recommendation(output,offers) ? output : null;
}
