export type AppRegistryOption = {
  label: string;
  value: string;
};

export type InternalAppDefinition = {
  slug: string;
  name: string;
  description: string;
  urlPath: string;
  alternatePaths: AppRegistryOption[];
  profileOptions: AppRegistryOption[];
};

export const internalApps: InternalAppDefinition[] = [
  {
    slug: "mba-cotacoes",
    name: "MBA Cotações",
    description: "Sistema para cotações, vendedores, respostas e pedidos.",
    urlPath: "/apps/mbacotacoes",
    alternatePaths: [
      { label: "Entrada do portal - /apps/mbacotacoes", value: "/apps/mbacotacoes" },
      { label: "Entrada do portal - /apps/mba-cotacoes", value: "/apps/mba-cotacoes" },
      { label: "App direto - /cotacoes", value: "/cotacoes" }
    ],
    profileOptions: [
      { label: "Admin da empresa", value: "admin_empresa" },
      { label: "Comprador", value: "comprador" },
      { label: "Vendedor", value: "vendedor" },
      { label: "Visualizador", value: "visualizador" }
    ]
  },
  {
    slug: "dronegestor",
    name: "DroneGestor",
    description: "Gestão simples da operação com drone agrícola: OS, calda, segurança, checklist, SARPAS, execução e histórico.",
    urlPath: "/apps/dronegestor",
    alternatePaths: [
      { label: "Entrada do DroneGestor - /apps/dronegestor", value: "/apps/dronegestor" },
      { label: "Operação de campo - /apps/dronegestor/campo", value: "/apps/dronegestor/campo" },
      { label: "Clientes e OS - /apps/dronegestor/gestao", value: "/apps/dronegestor/gestao" },
      { label: "Histórico - /apps/dronegestor/historico", value: "/apps/dronegestor/historico" },
      { label: "Calculadora pública - /apps/dronegestor/calculadora", value: "/apps/dronegestor/calculadora" }
    ],
    profileOptions: [
      { label: "Admin da empresa", value: "admin_empresa" },
      { label: "Gestor operacional", value: "gestor_operacional" },
      { label: "Responsável técnico", value: "responsavel_tecnico" },
      { label: "Piloto", value: "piloto" },
      { label: "Aplicador CAAR", value: "aplicador_caar" },
      { label: "Visualizador", value: "visualizador" }
    ]
  },
];

export const internalAppSlugOptions = internalApps.map((app) => ({
  label: `${app.name} (${app.slug})`,
  value: app.slug
}));

export const internalAppRouteOptions = internalApps.flatMap((app) => app.alternatePaths);

export function normalizeRegistrySlug(slug: string) {
  if (slug === "mbacotacoes") return "mba-cotacoes";
  if (slug === "bike-comanda") return "bikecomanda";
  if (slug === "lex-gestor") return "lexgestor";
  return slug;
}

export function getInternalAppBySlug(slug: string) {
  const normalizedSlug = normalizeRegistrySlug(slug);
  return internalApps.find((app) => app.slug === normalizedSlug) ?? null;
}

export function getProfileOptionsForAppSlug(slug: string) {
  return getInternalAppBySlug(slug)?.profileOptions ?? [];
}
