import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import dbConnect from '@/lib/db';
import User from '@/models/User';

const ALLOWED_ROLES = [
    'Admin',
    'Sales Person',
    'Lead',
    'Member',
];

const MEETING_HOST_ROLES = [
    'Admin',
    'Lead',
];

export async function GET() {
    try {
        const session = await getServerSession(authOptions);

        if (!session?.user) {
            return NextResponse.json(
                { error: 'Unauthorized' },
                { status: 401 }
            );
        }

        const role = session.user.role;

        if (!role || !ALLOWED_ROLES.includes(role)) {
            return NextResponse.json(
                { error: 'Forbidden' },
                { status: 403 }
            );
        }

        await dbConnect();

        const isAdmin = role === 'Admin';

        const users = await User.find(
            {
                status: 'Active',
                role: {
                    $in: isAdmin
                        ? ALLOWED_ROLES
                        : MEETING_HOST_ROLES,
                },
            },
            isAdmin
                ? '_id name email role'
                : '_id name role'
        )
            .sort({ name: 1 })
            .lean();

        return NextResponse.json({ users });

    } catch (error: unknown) {
        console.error('Failed to fetch CRM users:', error);

        return NextResponse.json(
            { error: 'Failed to fetch users' },
            { status: 500 }
        );
    }
}