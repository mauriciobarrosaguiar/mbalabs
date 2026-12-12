// Public business contact used in the MBA drone training brand material.
const phone="5563984326004";
export function contactUrl(message:string){return "https://wa.me/"+phone+"?text="+encodeURIComponent(message);}
