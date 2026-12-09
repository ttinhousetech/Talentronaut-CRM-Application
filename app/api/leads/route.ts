import { NextResponse } from 'next/server';
import mongoose from 'mongoose';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import dbConnect from '@/lib/db';
import Lead from '@/models/Lead';
import Source from '@/models/Source';
import '@/models/User';
import { assignLeadToSalesPerson } from '@/lib/leadRoutingService';

const ALLOWED_ROLES = [
    'Admin',
    'Lead',
    'Sales Person',
    'Member',
];

const CREATE_FIELDS = [
    'firstName',
    'lastName',
    'email',
    'phone',
    'company',
    'sourceUrl',
    'sourceType',
    'source',
    'assignedTo',
    'value',
    'status',
    'details',
];

export async function GET(req: Request) {
    try {
        const session = await getServerSession(authOptions);
        const user = session?.user as any;

        if (!user?.id) {
            return NextResponse.json(
                { error: 'Unauthorized' },
                { status: 401 }
            );
        }

        if (!ALLOWED_ROLES.includes(user.role)) {
            return NextResponse.json(
                { error: 'Forbidden' },
                { status: 403 }
            );
        }

        await dbConnect();

        const { searchParams } = new URL(req.url);
        const sourceId = searchParams.get('sourceId');
        const campaignId = searchParams.get('campaignId');

        const query: Record<string, any> = {};

        // Apply record-level permissions.
        if (user.role === 'Lead') {
            query.$or = [
                { assignedTo: user.id },
                { 'meetings.hostId': user.id },
            ];
        } else if (user.role !== 'Admin') {
            query.assignedTo = user.id;
        }

        // Preserve source and campaign filtering.
        if (sourceId) {
            if (!mongoose.isValidObjectId(sourceId)) {
                return NextResponse.json(
                    { error: 'Invalid source ID' },
                    { status: 400 }
                );
            }

            query.source = sourceId;

        } else if (campaignId) {
            if (!mongoose.isValidObjectId(campaignId)) {
                return NextResponse.json(
                    { error: 'Invalid campaign ID' },
                    { status: 400 }
                );
            }

            const sources = await Source.find({
                campaign: campaignId,
            }).select('_id');

            query.source = {
                $in: sources.map(source => source._id),
            };
        }

        const leads = await Lead.find(query)
            .populate('assignedTo', 'name email')
            .populate('source', 'name')
            .sort({ createdAt: -1 });

        return NextResponse.json({ leads });

    } catch (error) {
        console.error('Leads GET error:', error);

        return NextResponse.json(
            { error: 'Failed to fetch leads' },
            { status: 500 }
        );
    }
}

export async function POST(req: Request) {
    try {
        const session = await getServerSession(authOptions);
        const user = session?.user as any;

        if (!user?.id) {
            return NextResponse.json(
                { error: 'Unauthorized' },
                { status: 401 }
            );
        }

        // Only Admin can manually create leads.
        if (user.role !== 'Admin') {
            return NextResponse.json(
                { error: 'Forbidden' },
                { status: 403 }
            );
        }

        const body = await req.json();

        if (
            !body ||
            typeof body !== 'object' ||
            Array.isArray(body)
        ) {
            return NextResponse.json(
                { error: 'Invalid request body' },
                { status: 400 }
            );
        }

        // Allow only supported lead fields.
        const leadData: Record<string, any> = {};

        for (const field of CREATE_FIELDS) {
            if (
                Object.prototype.hasOwnProperty.call(body, field)
            ) {
                leadData[field] = body[field];
            }
        }

        if (
            leadData.assignedTo &&
            (
                typeof leadData.assignedTo !== 'string' ||
                !mongoose.isValidObjectId(leadData.assignedTo)
            )
        ) {
            return NextResponse.json(
                { error: 'Invalid assigned user' },
                { status: 400 }
            );
        }

        await dbConnect();

        const lead = await Lead.create(leadData);

        // Preserve automatic lead routing.
        if (!leadData.assignedTo) {
            await assignLeadToSalesPerson(lead._id);
        }

        return NextResponse.json(
            { lead },
            { status: 201 }
        );

    } catch (error) {
        console.error('Leads POST error:', error);

        if (
            error instanceof mongoose.Error.ValidationError ||
            error instanceof mongoose.Error.CastError ||
            error instanceof SyntaxError
        ) {
            return NextResponse.json(
                { error: 'Invalid lead data' },
                { status: 400 }
            );
        }

        return NextResponse.json(
            { error: 'Failed to create lead' },
            { status: 500 }
        );
    }
}