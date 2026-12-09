import { NextResponse } from 'next/server';

export async function GET() {
    return NextResponse.json(
        { error: 'Lead seeding endpoint is disabled.' },
        { status: 403 }
    );
}

export async function POST() {
    return NextResponse.json(
        { error: 'Lead seeding endpoint is disabled.' },
        { status: 403 }
    );
}