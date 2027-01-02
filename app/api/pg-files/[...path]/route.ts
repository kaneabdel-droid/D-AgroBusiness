import { NextRequest, NextResponse } from 'next/server'
import { neon } from '@neondatabase/serverless'
import { getNeonDatabaseUrl, isNeonMode } from '@/lib/neon-engine/session'

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ path: string[] }> }
) {
  if (!isNeonMode()) {
    return new NextResponse('Not found', { status: 404 })
  }
  const { path: parts } = await context.params
  if (!parts || parts.length < 2) {
    return new NextResponse('Bad request', { status: 400 })
  }
  const [bucket, ...rest] = parts
  const filePath = rest.join('/')
  const sql = neon(getNeonDatabaseUrl())
  const rows = (await sql.query(
    'SELECT content_type, data_base64 FROM public.demba_files WHERE bucket = $1 AND path = $2 LIMIT 1',
    [bucket, filePath]
  )) as any[]
  if (!rows[0]) {
    return new NextResponse('Not found', { status: 404 })
  }
  const buf = Buffer.from(rows[0].data_base64, 'base64')
  return new NextResponse(buf, {
    status: 200,
    headers: {
      'Content-Type': rows[0].content_type || 'application/octet-stream',
      'Cache-Control': 'public, max-age=3600',
    },
  })
}

