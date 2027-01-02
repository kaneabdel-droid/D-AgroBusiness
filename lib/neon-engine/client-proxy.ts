'use client'

type OpCall = { method: string; args: any[] }

class NeonBrowserQueryBuilder {
  private table: string
  private ops: OpCall[] = []

  constructor(table: string) {
    this.table = table
  }

  private push(method: string, args: any[]) {
    this.ops.push({ method, args })
    return this
  }

  select(...args: any[]) { return this.push('select', args) }
  insert(...args: any[]) { return this.push('insert', args) }
  update(...args: any[]) { return this.push('update', args) }
  upsert(...args: any[]) { return this.push('upsert', args) }
  delete(...args: any[]) { return this.push('delete', args) }
  eq(...args: any[]) { return this.push('eq', args) }
  neq(...args: any[]) { return this.push('neq', args) }
  gt(...args: any[]) { return this.push('gt', args) }
  gte(...args: any[]) { return this.push('gte', args) }
  lt(...args: any[]) { return this.push('lt', args) }
  lte(...args: any[]) { return this.push('lte', args) }
  like(...args: any[]) { return this.push('like', args) }
  ilike(...args: any[]) { return this.push('ilike', args) }
  is(...args: any[]) { return this.push('is', args) }
  in(...args: any[]) { return this.push('in', args) }
  contains(...args: any[]) { return this.push('contains', args) }
  match(...args: any[]) { return this.push('match', args) }
  filter(...args: any[]) { return this.push('filter', args) }
  not(...args: any[]) { return this.push('not', args) }
  or(...args: any[]) { return this.push('or', args) }
  order(...args: any[]) { return this.push('order', args) }
  limit(...args: any[]) { return this.push('limit', args) }
  range(...args: any[]) { return this.push('range', args) }
  single() { return this.push('single', []) }
  maybeSingle() { return this.push('maybeSingle', []) }

  private async run() {
    const res = await fetch('/api/pg-db', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ kind: 'query', table: this.table, ops: this.ops }),
    })
    return res.json()
  }

  then<TResult1 = any, TResult2 = never>(
    onfulfilled?: ((value: any) => TResult1 | PromiseLike<TResult1>) | null,
    onrejected?: ((reason: any) => TResult2 | PromiseLike<TResult2>) | null
  ): Promise<TResult1 | TResult2> {
    return this.run().then(onfulfilled, onrejected)
  }
}

export function createNeonBrowserClient() {
  return {
    from(table: string) {
      return new NeonBrowserQueryBuilder(table)
    },
    async rpc(fnName: string, params?: Record<string, any>) {
      const res = await fetch('/api/pg-db', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ kind: 'rpc', fnName, params }),
      })
      return res.json()
    },
    auth: {
      async getUser() {
        const res = await fetch('/api/pg-db', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ kind: 'auth', method: 'getUser' }),
        })
        return res.json()
      },
      async getSession() {
        const res = await fetch('/api/pg-db', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ kind: 'auth', method: 'getUser' }),
        })
        const json = await res.json()
        return { data: { session: json?.data?.user ? { user: json.data.user } : null }, error: null }
      },
      async signOut() {
        const res = await fetch('/api/pg-db', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ kind: 'auth', method: 'signOut' }),
        })
        return res.json()
      },
      onAuthStateChange() {
        return { data: { subscription: { unsubscribe() {} } } }
      },
    },
  }
}

