const forms = {
  phone: {
    variants:[{storage:'128gb',color:'siyah',ram:'8'},{storage:'256gb',color:'siyah',ram:'8'},{storage:'128gb',color:'beyaz',ram:'8'}],
    title:(i,v) => 'Atlas Cep Telefonu M' + i + ' ' + v.storage + ' ' + v.color + ' ' + v.ram + ' GB RAM'
  },
  shoe: {
    variants:[{size:'41',color:'beyaz'},{size:'42',color:'beyaz'},{size:'41',color:'siyah'}],
    title:(i,v) => 'Atlas Koşu Ayakkabısı S' + i + ' ' + v.size + ' Numara ' + v.color
  },
  care: {
    variants:[{amount:'400ml',pack:'2',type:'sampuan'},{amount:'500ml',pack:'2',type:'sampuan'},{amount:'400ml',pack:'3',type:'sampuan'}],
    title:(i,v) => 'Atlas Bakım Şampuanı P' + i + ' ' + v.amount + ' ' + v.pack + ' adet'
  }
};
export const pairs = Object.entries(forms).flatMap(([category, form]) =>
  Array.from({length:15}, (_, i) => {
    const id = category + '-' + (i + 1);
    const record = (v, other) => ({
      title:form.title(i + 1,v) + (other && i % 3 === 0 ? ' Türkiye Garantili' : ''),
      brand:'Atlas', model:i % 4 === 0 ? null : category + '-' + (i + 1), gtin:null, category,
      variantAttributes:v
    });
    const left = record(form.variants[0], false);
    const sameVariant = record(form.variants[0], true);
    const different = record(form.variants[1 + i % 2],true);
    if (i === 12) sameVariant.variantAttributes = {...sameVariant.variantAttributes, [Object.keys(form.variants[0])[0]]:null};
    return [
      {id:id + '-same',left,right:sameVariant,same:true},
      {id:id + '-different',left,right:different,same:false}
    ];
  }).flat());
