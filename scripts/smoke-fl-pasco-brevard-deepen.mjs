const cases = [
  { label:'Pasco Congress', regionCode:'FL', countyHint:'Pasco', address:'6140 Congress St, New Port Richey, FL 34653', lat:28.244, lng:-82.72 },
  { label:'Brevard Garden', regionCode:'FL', countyHint:'Brevard', address:'3285 Garden St, Titusville, FL 32796', lat:28.591, lng:-80.82 },
  { label:'Flagler Front', regionCode:'FL', countyHint:'Flagler', address:'75 Front St, Palm Coast, FL 32137', lat:29.585, lng:-81.208 },
  { label:'Leon Arizona', regionCode:'FL', countyHint:'Leon', address:'Arizona St, Tallahassee, FL 32304', lat:30.45, lng:-84.3 },
  { label:'Nassau 14th', regionCode:'FL', countyHint:'Nassau', address:'1905 S 14th St, Fernandina Beach, FL 32034', lat:30.655, lng:-81.455 },
];
const { lookupParcelTax } = await import('../src/lib/data/parcel-tax.ts');
for (const c of cases) {
  const t0=Date.now();
  const r=await lookupParcelTax(c);
  const d=r.data||{}; const sale=d.priorSaleHistory?.[0];
  console.log(JSON.stringify({
    label:c.label, status:r.status, source:(r.source||'').slice(0,72), ms:Date.now()-t0,
    owner:d.ownerName||null, legal:(d.legalDescription||'').slice(0,36)||null,
    sale:sale?.amountUsd??d.lastSalePriceUsd??null, saleDate:sale?.dateLabel??d.lastSaleDate??null,
  }));
}
