const cases = [
  { label:'Osceola noHint ZIP', regionCode:'FL', address:'4401 13th St, St Cloud, FL 34769', lat:28.2485, lng:-81.2812 },
  { label:'Hernando noHint ZIP', regionCode:'FL', address:'13054 Hilary St, Spring Hill, FL 34609', lat:28.478, lng:-82.525 },
  { label:'Martin noHint ZIP', regionCode:'FL', address:'2316 NW Waterbury St, Jensen Beach, FL 34957', lat:27.241, lng:-80.23 },
  { label:'Citrus Inverness', regionCode:'FL', countyHint:'Citrus', address:'1795 W Main St, Inverness, FL 34450', lat:28.839, lng:-82.34 },
  { label:'Walton SRB', regionCode:'FL', countyHint:'Walton', address:'281 Garfield St, Santa Rosa Beach, FL 32459', lat:30.35, lng:-86.2 },
  { label:'Putnam Crescent', regionCode:'FL', countyHint:'Putnam', address:'350 N Summit St, Crescent City, FL 32112', lat:29.43, lng:-81.51 },
];
const { lookupParcelTax } = await import('../src/lib/data/parcel-tax.ts');
for (const c of cases) {
  const t0=Date.now();
  const r=await lookupParcelTax(c);
  const d=r.data; const sale=d?.priorSaleHistory?.[0];
  console.log(JSON.stringify({label:c.label,status:r.status,source:r.source,ms:Date.now()-t0,owner:d?.ownerName,sale:sale?.amountUsd??d?.lastSalePriceUsd,legal:d?.legalDescription?.slice?.(0,40)}));
}
