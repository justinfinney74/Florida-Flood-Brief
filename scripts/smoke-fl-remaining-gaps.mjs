/** Probe FL counties that may still blank owner/sale/legal. */
const cases = [
  // Sparse EHWATER layers previously empty
  { label:'Lafayette Mayo', regionCode:'FL', countyHint:'Lafayette', address:'100 Main St, Mayo, FL 32066', lat:30.053, lng:-83.175 },
  { label:'Suwannee Live Oak', regionCode:'FL', countyHint:'Suwannee', address:'215 Pine Ave, Live Oak, FL 32064', lat:30.295, lng:-82.984 },
  { label:'Taylor Perry', regionCode:'FL', countyHint:'Taylor', address:'111 W Green St, Perry, FL 32347', lat:30.117, lng:-83.582 },
  { label:'Baker Macclenny', regionCode:'FL', countyHint:'Baker', address:'32 Lowder St, Macclenny, FL 32063', lat:30.282, lng:-82.122 },
  // Dedicated adapters that may lack sale
  { label:'Bay Panama City', regionCode:'FL', countyHint:'Bay', address:'3014 Harrier St, Panama City, FL 32405', lat:30.191, lng:-85.662 },
  { label:'Volusia Daytona', regionCode:'FL', countyHint:'Volusia', address:'301 S Beach St, Daytona Beach, FL 32114', lat:29.207, lng:-81.018 },
  { label:'Brevard Melbourne', regionCode:'FL', countyHint:'Brevard', address:'3285 Garden St, Titusville, FL 32796', lat:28.591, lng:-80.82 },
  { label:'Pasco New Port Richey', regionCode:'FL', countyHint:'Pasco', address:'6140 Congress St, New Port Richey, FL 34653', lat:28.244, lng:-82.72 },
  { label:'Flagler Palm Coast', regionCode:'FL', countyHint:'Flagler', address:'75 Front St, Palm Coast, FL 32137', lat:29.585, lng:-81.208 },
  { label:'Leon Tallahassee', regionCode:'FL', countyHint:'Leon', address:'301 S Monroe St, Tallahassee, FL 32301', lat:30.438, lng:-84.281 },
  { label:'Alachua Gainesville', regionCode:'FL', countyHint:'Alachua', address:'3631 N Main St, Gainesville, FL 32609', lat:29.689, lng:-82.321 },
  { label:'Nassau Fernandina', regionCode:'FL', countyHint:'Nassau', address:'11 S 4th St, Fernandina Beach, FL 32034', lat:30.671, lng:-81.462 },
];
const { lookupParcelTax } = await import('../src/lib/data/parcel-tax.ts');
const rows=[];
for (const c of cases) {
  const t0=Date.now();
  try {
    const r=await lookupParcelTax(c);
    const d=r.data||{};
    const sale=d.priorSaleHistory?.[0];
    const row={
      label:c.label, status:r.status, source:(r.source||'').slice(0,70),
      ms:Date.now()-t0,
      owner:!!d.ownerName, legal:!!d.legalDescription,
      sale:!!(sale?.amountUsd||d.lastSalePriceUsd),
      saleAmt:sale?.amountUsd??d.lastSalePriceUsd??null,
      ownerName:(d.ownerName||'').slice(0,28)||null,
      note:r.note||null,
    };
    rows.push(row);
    console.log(JSON.stringify(row));
  } catch(e) {
    console.log(JSON.stringify({label:c.label,status:'error',error:String(e)}));
  }
}
const thin=rows.filter(r=>r.status!=='ok'||!r.owner||!r.legal||!r.sale);
console.log(JSON.stringify({summary:{total:rows.length,ok:rows.filter(r=>r.status==='ok').length,thin:thin.map(t=>t.label)}}));
