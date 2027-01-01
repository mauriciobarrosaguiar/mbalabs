export const serviceNames = {pulverizacao:"Pulverização",solidos:"Aplicação de sólidos",mapeamento:"Mapeamento"};
export type ServiceLead={id:string;name:string;phone:string;city:string;uf:string;service:keyof typeof serviceNames;email:string|null;farm:string|null;source:string;agent:string;stage:string;follow_up:string|null;notes:string|null;offer:number|null;created_at:string;loss:string|null};
