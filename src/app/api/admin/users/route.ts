import { NextRequest, NextResponse } from 'next/server';
import { authSession } from '@/lib/auth';
import { authorize } from '@/lib/api-auth';

// GET /api/admin/users - List all users (Admin only)
export async function GET(request: NextRequest) {
  const auth = await authorize(request, ['municipality_admin']);
  if (!auth.user) return auth.error;

  const users = await authSession.getUsers();
  return NextResponse.json({ success: true, count: users.length, data: users });
}

// POST /api/admin/users - Provision a new Municipality Admin account
export async function POST(request: NextRequest) {
  try {
    const auth = await authorize(request, ['municipality_admin']);
    if (!auth.user) return auth.error;

    const body = await request.json();
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    const password = typeof body.password === 'string' ? body.password : '';

    if (!name || name.length < 2 || name.length > 120 || !email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254 || !password) {
      return NextResponse.json(
        { error: 'Missing or invalid required fields: name, email, password.' },
        { status: 400 }
      );
    }

    if (password.length < 8 || password.length > 128) {
      return NextResponse.json(
        { error: 'Password must be between 8 and 128 characters.' },
        { status: 400 }
      );
    }

    const newAdmin = await authSession.createAdminUser(auth.user.role, { name, email, password });

    return NextResponse.json(
      {
        success: true,
        message: `Municipality Admin account successfully created for ${newAdmin.name}!`,
        user: newAdmin
      },
      { status: 201 }
    );
  } catch (error: any) {
    return NextResponse.json({ error: error.message || 'Failed to create admin user.' }, { status: 400 });
  }
}
