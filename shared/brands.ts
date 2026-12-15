// Fonte única das marcas suportadas no login da Velvet.
// Usado tanto no client (composables) quanto no server (validação admin).

export interface BrandConfig {
  slug: string
  name: string
  baseDomain: string
  userCollection: string
  // Link de cadastro/afiliado da casa (usado no KYC e em "Criar conta")
  affiliateUrl: string
}

export const BRANDS: BrandConfig[] = [
  {
    slug: 'esportiva',
    name: 'Velvet',
    baseDomain: 'bet.br',
    userCollection: 'users_eb',
    affiliateUrl: 'https://go.velvetspin.io/c/zd1ikf'
  }
]

export const DEFAULT_BRAND: BrandConfig = BRANDS[0]!

export const getBrand = (slug?: string | null): BrandConfig =>
  BRANDS.find((b) => b.slug === slug) || DEFAULT_BRAND
