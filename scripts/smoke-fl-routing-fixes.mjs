const cases = [
  { label:'Osceola noHint', regionCode:'FL', address:'4401 13th St, St Cloud, FL 34769', lat:28.2485, lng:-81.2812 },
  { label:'Hernando noHint', regionCode:'FL', address:'13054 Hilary St, Spring Hill, FL 34609', lat:28.478, lng:-82.525 },
  { label:'Martin noHint', regionCode:'FL', address:'2316 NW Waterbury St, Jensen Beach, FL 34957', lat:27.241, lng:-80.23 },
  { label:'Citrus zeroPad', regionCode:'FL', countyHint:'Citrus', address:'1795 W Main St, Inverness, FL 34450', lat:28.839, lng:-82.34 },
  { label:'Okaloosa Crestview', regionCode:'FL', countyHint:'Okaloosa', address:'302 Wilson St, Crestview, FL 32536', lat:30.756, lng:-86.571 },
  { label:'Clay Orange Park', regionCode:'FL', countyHint:'Clay', address:'1701 Smith St, Orange Park, FL 32073', lat:30.166, lng:-81.706 },
  { label:'Pinellas Clearwater', regionCode:'FL', address:'100 Main St, Safety Harbor, FL 34695', lat:27.9907, lng:-82.6932 },
];
const { lookupParcelTax } = await import('../src/lib/data/parcel-tax.ts');
let ok=0;
for (const c of cases) {
  const t0=Date.now();
  const r=await lookupParcelTax(c);
  const d=r.data; const sale=d?.priorSaleHistory?.[0];
  const row={label:c.label,status:r.status,source:r.source,ms:Date.now()-t0,owner:d?.ownerName??null,sale:sale?.amountUsd??d?.lastSalePriceUsd??null};
  if(r.status==='ok'&&d?.ownerName) ok++;
  console.log(JSON.stringify(row));
}
console.log(JSON.stringify({ok,total:cases.length}));
