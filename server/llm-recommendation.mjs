import '../extension/core.js';

export const recommendationSchema = {
  type:'object', additionalProperties:false, required:['id','criteria'],
  properties:{
    id:{type:'string'},
    criteria:{type:'array',items:{type:'string',enum:Compare.reasons}}
  }
};

export function buildRecommendation(choice, offers) {
  const output = Compare.buildRecommendation(choice,offers);
  return Compare.recommendation(output,offers) ? output : null;
}
