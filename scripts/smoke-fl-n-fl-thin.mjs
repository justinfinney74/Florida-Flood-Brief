const cases = [
  { label:'Flagler 125 Front', regionCode:'FL', countyHint:'Flagler', address:'125 Front St, Palm Coast, FL 32137', lat:29.585, lng:-81.21 },
  { label:'Flagler Stone Lake', regionCode:'FL', countyHint:'Flagler', address:'1026 Stone Lake Dr, Palm Coast, FL 32137', lat:29.52, lng:-81.25 },
  { label:'Lafayette 129', regionCode:'FL', countyHint:'Lafayette', address:'129 Main St, Mayo, FL 32066', lat:30.053, lng:-83.175 },
  { label:'Suwannee 16912', regionCode:'FL', countyHint:'Suwannee', address:'16912 144th St, Live Oak, FL 32060', lat:30.35, lng:-83.05 },
  { label:'Taylor 1607', regionCode:'FL', countyHint:'Taylor', address:'1607 S Jefferson St, Perry, FL 32348', lat:30.1, lng:-83.58 },
];
const { lookupParcelTax } = await import('../src/lib/data/parcel-tax.ts');
for (const c of cases) {
  const t0=Date.now();
  const r=await lookupParcelTax(c);
  const d=r.data||{}; const sale=d.priorSaleHistory?.[0];
  console.log(JSON.stringify({
    label:c.label, status:r.status, source:(r.source||'').slice(0,70), ms:Date.now()-t0,
    owner:d.ownerName||null, legal:(d.legalDescription||'').slice(0,40)||null,
    sale:sale?.amountUsd??d.lastSalePriceUsd??null, saleDate:sale?.dateLabel??d.lastSaleDate??null,
    note:r.note||null,
  }));
}
