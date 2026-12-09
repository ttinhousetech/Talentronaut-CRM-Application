import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth/next';
import { authOptions } from '@/lib/auth';
import dbConnect from '@/lib/db';
import Lead from '@/models/Lead';
import Notification from '@/models/Notification';
import '@/models/Source';
import { startOfDay, endOfDay } from 'date-fns';
import mongoose from 'mongoose';

const ALLOWED_ROLES = [
    'Admin',
    'Sales Person',
    'Lead',
    'Member',
];

const ACTIVE_LEAD_STATUSES = [
    'New',
    'In Progress',
    'Contacted',
    'Needs Analysis',
    'Proposal Sent',
    'Qualified',
] as const;

const ACTIVE_MEETING_STATUSES = [
    'Scheduled',
    'Rescheduled',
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

        const userId = (session.user as any).id;
        const role = (session.user as any).role;

        if (
            typeof userId !== 'string' ||
            !mongoose.Types.ObjectId.isValid(userId)
        ) {
            return NextResponse.json(
                { error: 'Invalid user session' },
                { status: 401 }
            );
        }

        if (!ALLOWED_ROLES.includes(role)) {
            return NextResponse.json(
                { error: 'Access denied' },
                { status: 403 }
            );
        }

        await dbConnect();

        const objectIdUserId = new mongoose.Types.ObjectId(userId);
        const todayStart = startOfDay(new Date());
        const todayEnd = endOfDay(new Date());

        const resultData: any = {
            role,
            activeLeads: [],
            todayMeetings: [],
            assignedToday: [],
            unassignedLeads: [],
            stats: {},
            notifications: [],
        };

        if (role === 'Admin') {
            const [
                activeLeads,
                totalAssigned,
                unassigned,
                convertedLeads,
            ] = await Promise.all([
                Lead.find({
                    status: { $in: ACTIVE_LEAD_STATUSES },
                })
                    .sort({ updatedAt: -1 })
                    .limit(15)
                    .populate('source')
                    .lean(),

                Lead.countDocuments({
                    assignedTo: { $ne: null },
                }),

                Lead.countDocuments({
                    assignedTo: null,
                }),

                Lead.countDocuments({
                    status: 'Won',
                }),
            ]);

            resultData.activeLeads = activeLeads;

            resultData.stats = {
                totalAssigned,
                unassigned,
                convertedLeads,
            };
        } else if (role === 'Lead') {
            const leadsWithMeetings = await Lead.find({
                meetings: {
                    $elemMatch: {
                        hostId: objectIdUserId,
                        date: {
                            $gte: todayStart,
                            $lte: todayEnd,
                        },
                        status: {
                            $in: ACTIVE_MEETING_STATUSES,
                        },
                    },
                },
            })
                .select('firstName lastName meetings')
                .lean();

            const todayMeetings: any[] = [];

            for (const lead of leadsWithMeetings) {
                for (const meeting of lead.meetings || []) {
                    const meetingDate = new Date(meeting.date);

                    if (
                        meeting.hostId?.toString() === userId &&
                        meetingDate >= todayStart &&
                        meetingDate <= todayEnd &&
                        ACTIVE_MEETING_STATUSES.includes(meeting.status)
                    ) {
                        todayMeetings.push({
                            ...meeting,
                            leadId: lead._id,
                            leadName: `${lead.firstName} ${lead.lastName}`,
                        });
                    }
                }
            }

            todayMeetings.sort(
                (a, b) =>
                    new Date(a.date).getTime() -
                    new Date(b.date).getTime()
            );

            resultData.todayMeetings = todayMeetings;

            resultData.stats = {
                meetingsToday: todayMeetings.length,
            };
        } else if (
            role === 'Sales Person' ||
            role === 'Member'
        ) {
            const [
                assignedToday,
                activeLeads,
                totalAssigned,
                convertedLeads,
            ] = await Promise.all([
                Lead.find({
                    assignedTo: objectIdUserId,
                    createdAt: {
                        $gte: todayStart,
                        $lte: todayEnd,
                    },
                })
                    .sort({ createdAt: -1 })
                    .populate('source')
                    .lean(),

                Lead.find({
                    assignedTo: objectIdUserId,
                    status: {
                        $in: ACTIVE_LEAD_STATUSES,
                    },
                })
                    .sort({ updatedAt: -1 })
                    .limit(10)
                    .populate('source')
                    .lean(),

                Lead.countDocuments({
                    assignedTo: objectIdUserId,
                }),

                Lead.countDocuments({
                    assignedTo: objectIdUserId,
                    status: 'Won',
                }),
            ]);

            resultData.assignedToday = assignedToday;
            resultData.activeLeads = activeLeads;

            resultData.stats = {
                totalAssigned,
                convertedLeads,
                leadsToday: assignedToday.length,
            };
        }

        const notifications = await Notification.find({
            userId: objectIdUserId,
            read: false,
        })
            .sort({ createdAt: -1 })
            .limit(50)
            .lean();

        resultData.notifications = notifications.map(
            (notification) => ({
                id: String(notification._id),
                title: notification.title,
                message: notification.message,
                type:
                    notification.type === 'System'
                        ? 'info'
                        : notification.type.toLowerCase(),
                read: notification.read,
                link: notification.link || null,
                createdAt: notification.createdAt,
                time: new Date(
                    notification.createdAt
                ).toLocaleString('en-IN'),
            })
        );

        return NextResponse.json(resultData);
    } catch (error) {
        console.error('Sales my-day API error:', error);

        return NextResponse.json(
            { error: 'Failed to load dashboard data' },
            { status: 500 }
        );
    }
}
