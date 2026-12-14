// Compare the entire cash proposal with the individual cash reference.
export const individualCashPrice=329700;
export function corporateSavings(net:number,participants:number,referencePrice=individualCashPrice){
 const reference=referencePrice*participants;
 const difference=reference-net;
 return {participants,reference,perPerson:Math.round(net/participants),savingsTotal:Math.max(0,difference),savingsPerPerson:Math.round(Math.max(0,difference)/participants),hasSavings:difference>0};
}
