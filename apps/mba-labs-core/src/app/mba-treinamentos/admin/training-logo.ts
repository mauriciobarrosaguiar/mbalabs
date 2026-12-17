import {readFileSync} from "node:fs";
import {join} from "node:path";
import {trainingBrandLogoPath} from "../brand";

// Use the same original PNG in documents and the website; keep template revisions immutable.
export function getTrainingLogo():Buffer{
 const relative=join("public",trainingBrandLogoPath.slice(1));
 try{return readFileSync(join(process.cwd(),relative))}
 catch(error){
  if((error as NodeJS.ErrnoException).code!=="ENOENT")throw error;
  return readFileSync(join(process.cwd(),"apps","mba-labs-core",relative));
 }
}
