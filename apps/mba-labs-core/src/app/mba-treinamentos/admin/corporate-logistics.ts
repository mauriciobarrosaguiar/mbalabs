import {z} from "zod";
import {money} from "./payment-plan";

const quantity=(max:number,integer=false)=>z.string().max(32).refine(s=>s===""|| (Number.isFinite(Number(s))&&Number(s)>=0&&Number(s)<=max&&(!integer||Number.isInteger(Number(s)))),"Quantidade inválida");
export const logisticsSchema=z.object({
 km:quantity(100000),kmRate:quantity(1000000),hotelNights:quantity(365,true),hotelRate:quantity(1000000),hotelProvided:z.boolean(),
 mealDays:quantity(365,true),mealsPerDay:quantity(20,true),mealRate:quantity(1000000),foodProvided:z.boolean()
});
export type LogisticsDetails=z.infer<typeof logisticsSchema>;
export const emptyLogistics:LogisticsDetails={km:"0",kmRate:"0",hotelNights:"0",hotelRate:"0",hotelProvided:false,mealDays:"0",mealsPerDay:"0",mealRate:"0",foodProvided:false};
const num=(s:string)=>Math.max(0,Number(s)||0);
const cents=(s:string)=>Math.round(num(s)*100);
export function logisticsAmounts(d:LogisticsDetails){
 return {travel:Math.round(num(d.km)*cents(d.kmRate)),hotel:d.hotelProvided?0:num(d.hotelNights)*cents(d.hotelRate),food:d.foodProvided?0:num(d.mealDays)*num(d.mealsPerDay)*cents(d.mealRate)};
}
export function validLogistics(d:LogisticsDetails){
 return logisticsSchema.safeParse(d).success&&Object.values(logisticsAmounts(d)).every(v=>Number.isSafeInteger(v)&&v>=0&&v<=100000000);
}
const quantityLabel=(s:string)=>num(s).toLocaleString("pt-BR",{maximumFractionDigits:4});
export function logisticsLabels(d?:LogisticsDetails|null){
 return d?{
 travel:"Deslocamento ("+quantityLabel(d.km)+" km x "+money(cents(d.kmRate))+"/km)",
 hotel:d.hotelProvided?"Hospedagem (fornecida pela contratante)":"Hospedagem ("+quantityLabel(d.hotelNights)+" diária(s) x "+money(cents(d.hotelRate))+")",
 food:d.foodProvided?"Alimentação (fornecida no local pela contratante)":"Alimentação ("+quantityLabel(d.mealDays)+" dia(s) x "+quantityLabel(d.mealsPerDay)+" refeição(ões)/dia x "+money(cents(d.mealRate))+")"
 }:{travel:"Deslocamento",hotel:"Hospedagem",food:"Alimentação"};
}
