import Link from "next/link";
import styles from "./admin.module.css";
export default function ContractDownload({id}:{id:string;automatic?:boolean}){
 return <Link className={styles.download} href={"?tab=contratos&gerar="+encodeURIComponent(id)}>Abrir contrato para edição</Link>;
}
