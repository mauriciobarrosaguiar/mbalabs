import Link from "next/link";
import styles from "../../treinamentos.module.css";
export default function AccessDenied() {
  return <main className={styles.verifyPage}><div className={styles.verifyCard}><h1>Acesso administrativo restrito</h1><p>Somente a conta responsável pelos treinamentos, autorizada no MBA Labs, pode acessar este painel.</p><p className={styles.note}>Se você é o responsável, confirme a configuração do acesso administrativo.</p><Link href="/mba-treinamentos" className={styles.primary}>Voltar ao site</Link></div></main>;
}
