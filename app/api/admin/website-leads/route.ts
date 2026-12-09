import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import dbConnect from '@/lib/db';
import Lead from '@/models/Lead';
import Source from '@/models/Source';
import Campaign from '@/models/Campaign';
import Subdomain from '@/models/Subdomain';
import Domain from '@/models/Domain';
import '@/models/User';

const WEBSITE_DOMAIN_NAME = 'Talentronaut Website';

const SERVICES = [
    'Technical Solutions',
    'Enterprise Operation',
    'Talent Hire',
    'Consultation',
    'Bespoke Solution',
];

export async function GET(req: Request) {
    try {
        const session = await getServerSession(authOptions);

        if (!session?.user) {
            return NextResponse.json(
                { error: 'Unauthorized' },
                { status: 401 }
            );
        }

        if (session.user.role !== 'Admin') {
            return NextResponse.json(
                { error: 'Forbidden' },
                { status: 403 }
            );
        }

        await dbConnect();

        const { searchParams } = new URL(req.url);
        const serviceFilter = searchParams.get('service');

        const domain = await Domain.findOne({
            name: WEBSITE_DOMAIN_NAME,
        });

        if (!domain) {
            return NextResponse.json({
                leads: [],
                total: 0,
                services: SERVICES,
            });
        }

        // Optionally filter to a specific subdomain (service)
        const subdomainQuery = serviceFilter
            ? { domain: domain._id, name: serviceFilter }
            : { domain: domain._id };

        const subdomains = await Subdomain.find(
            subdomainQuery
        ).select('_id name');

        if (subdomains.length === 0) {
            return NextResponse.json({
                leads: [],
                total: 0,
                services: SERVICES,
            });
        }

        const campaigns = await Campaign.find({
            subdomain: {
                $in: subdomains.map((s) => s._id),
            },
        }).select('_id');

        if (campaigns.length === 0) {
            return NextResponse.json({
                leads: [],
                total: 0,
                services: SERVICES,
            });
        }

        const sources = await Source.find({
            campaign: {
                $in: campaigns.map((c) => c._id),
            },
        }).select('_id');

        if (sources.length === 0) {
            return NextResponse.json({
                leads: [],
                total: 0,
                services: SERVICES,
            });
        }

        const query = {
            source: {
                $in: sources.map((s) => s._id),
            },
        };

        const leads = await Lead.find(query)
            .populate('assignedTo', 'name email')
            .populate('source', 'name')
            .sort({ createdAt: -1 });

        return NextResponse.json({
            leads,
            total: leads.length,
            services: SERVICES,
        });

    } catch (error) {
        console.error('Failed to fetch website leads:', error);

        return NextResponse.json(
            { error: 'Failed to fetch website leads' },
            { status: 500 }
        );
    }
}