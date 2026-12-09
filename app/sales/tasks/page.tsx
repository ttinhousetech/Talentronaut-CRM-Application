'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSession } from 'next-auth/react';
import { useRouter } from 'next/navigation';
import {
    CheckSquare,
    CalendarCheck,
    FolderKanban,
    Clock,
    AlertTriangle,
    RefreshCw,
    Search,
    ExternalLink,
    ChevronRight,
} from 'lucide-react';

interface Meeting {
    _id: string;
    title: string;
    date: string;
    link?: string;
    status: string;
    notes?: string;
    hostId?: string | { _id: string };
    schedulerId?: string | { _id: string };
}

interface Lead {
    _id: string;
    firstName: string;
    lastName: string;
    company?: string;
    email?: string;
    status: string;
    assignedTo?: string | { _id: string };
    updatedAt?: string;
    meetings?: Meeting[];
}

interface Activity {
    id: string;
    type: 'lead' | 'meeting';
    title: string;
    leadName: string;
    company?: string;
    status: string;
    date?: string;
    notes?: string;
    link?: string;
    overdue: boolean;
}

const ACTIVE_LEAD_STATUSES = [
    'New',
    'In Progress',
    'Contacted',
    'Needs Analysis',
    'Proposal Sent',
    'Qualified',
];

const ACTIVE_MEETING_STATUSES = [
    'Scheduled',
    'Rescheduled',
];

function getId(value: unknown): string {
    if (typeof value === 'string') {
        return value;
    }

    if (value && typeof value === 'object' && '_id' in value) {
        return String(value._id);
    }

    return '';
}

function getSafeLink(link?: string): string | null {
    if (!link?.trim()) return null;

    try {
        const value = link.trim();

        const url = new URL(
            /^[a-z][a-z0-9+.-]*:/i.test(value)
                ? value
                : `https://${value}`
        );

        return ['http:', 'https:'].includes(url.protocol)
            ? url.href
            : null;
    } catch {
        return null;
    }
}

export default function MyTasksPage() {
    const router = useRouter();
    const { data: session, status: sessionStatus } = useSession();

    const [leads, setLeads] = useState<Lead[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [search, setSearch] = useState('');

    const [filter, setFilter] = useState<
        'all' | 'lead' | 'meeting' | 'overdue'
    >('all');

    const userId = (session?.user as any)?.id;
    const role = session?.user?.role;

    const fetchLeads = useCallback(async () => {
        if (sessionStatus !== 'authenticated') return;

        setLoading(true);
        setError('');

        try {
            const response = await fetch('/api/leads', {
                cache: 'no-store',
            });

            if (!response.ok) {
                throw new Error('Unable to load your activities.');
            }

            const result = await response.json();

            const records = Array.isArray(result)
                ? result
                : Array.isArray(result.data)
                    ? result.data
                    : Array.isArray(result.leads)
                        ? result.leads
                        : null;

            if (!records) {
                throw new Error('Unexpected leads response.');
            }

            setLeads(records);
        } catch (err) {
            console.error('My Tasks loading error:', err);

            setError(
                'Unable to load your activities. Please try again.'
            );
        } finally {
            setLoading(false);
        }
    }, [sessionStatus]);

    useEffect(() => {
        if (sessionStatus === 'authenticated') {
            fetchLeads();
        }

        if (sessionStatus === 'unauthenticated') {
            router.replace('/login');
        }
    }, [sessionStatus, fetchLeads, router]);

    const activities = useMemo<Activity[]>(() => {
        if (!userId || !role) return [];

        const result: Activity[] = [];
        const now = Date.now();

        for (const lead of leads) {
            const leadName = [
                lead.firstName,
                lead.lastName,
            ].filter(Boolean).join(' ');

            const isAssigned =
                getId(lead.assignedTo) === String(userId);

            if (
                (role === 'Admin' || isAssigned) &&
                ACTIVE_LEAD_STATUSES.includes(lead.status)
            ) {
                result.push({
                    id: `lead-${lead._id}`,
                    type: 'lead',
                    title: `Follow up with ${leadName}`,
                    leadName,
                    company: lead.company,
                    status: lead.status,
                    overdue: false,
                });
            }

            for (const meeting of lead.meetings || []) {
                const isHost =
                    getId(meeting.hostId) === String(userId);

                const isScheduler =
                    getId(meeting.schedulerId) === String(userId);

                const canViewMeeting =
                    role === 'Admin' ||
                    isAssigned ||
                    (role === 'Lead' && isHost);

                if (!canViewMeeting) continue;

                const isRelevant =
                    role === 'Admin' ||
                    isHost ||
                    isScheduler ||
                    isAssigned;

                if (
                    !isRelevant ||
                    !ACTIVE_MEETING_STATUSES.includes(
                        meeting.status
                    )
                ) {
                    continue;
                }

                const meetingTime = new Date(
                    meeting.date
                ).getTime();

                result.push({
                    id: `meeting-${lead._id}-${meeting._id}`,
                    type: 'meeting',
                    title: meeting.title,
                    leadName,
                    company: lead.company,
                    status: meeting.status,
                    date: meeting.date,
                    notes: meeting.notes,
                    link: meeting.link,
                    overdue:
                        Number.isFinite(meetingTime) &&
                        meetingTime < now,
                });
            }
        }

        return result.sort((a, b) => {
            if (a.overdue !== b.overdue) {
                return a.overdue ? -1 : 1;
            }

            if (a.date && b.date) {
                return (
                    new Date(a.date).getTime() -
                    new Date(b.date).getTime()
                );
            }

            if (a.date) return -1;
            if (b.date) return 1;

            return a.title.localeCompare(b.title);
        });
    }, [leads, userId, role]);

    const stats = useMemo(() => ({
        total: activities.length,
        leads: activities.filter(
            activity => activity.type === 'lead'
        ).length,
        meetings: activities.filter(
            activity => activity.type === 'meeting'
        ).length,
        overdue: activities.filter(
            activity => activity.overdue
        ).length,
    }), [activities]);

    const filteredActivities = useMemo(() => {
        const query = search.trim().toLowerCase();

        return activities.filter(activity => {
            const matchesFilter =
                filter === 'all' ||
                (filter === 'overdue' && activity.overdue) ||
                activity.type === filter;

            const matchesSearch =
                !query ||
                [
                    activity.title,
                    activity.leadName,
                    activity.company,
                    activity.status,
                ].some(value =>
                    value?.toLowerCase().includes(query)
                );

            return matchesFilter && matchesSearch;
        });
    }, [activities, search, filter]);

    if (loading || sessionStatus === 'loading') {
        return (
            <div className="flex min-h-[60vh] items-center justify-center">
                <div className="flex flex-col items-center gap-4">
                    <div className="h-12 w-12 rounded-full border-4 border-primary/20 border-t-primary animate-spin" />

                    <p className="text-sm font-semibold text-gray-400">
                        Loading your tasks...
                    </p>
                </div>
            </div>
        );
    }

    if (error) {
        return (
            <div className="flex min-h-[60vh] items-center justify-center">
                <div className="flex flex-col items-center gap-4 text-center">
                    <AlertTriangle className="h-10 w-10 text-amber-500" />

                    <p className="text-sm font-semibold text-gray-600">
                        {error}
                    </p>

                    <button
                        onClick={fetchLeads}
                        className="rounded-xl bg-primary px-5 py-2 text-sm font-bold text-primary-foreground"
                    >
                        Try Again
                    </button>
                </div>
            </div>
        );
    }

    return (
        <div className="space-y-8 pb-10">
            {/* Header */}
            <div className="flex items-start justify-between gap-4">
                <div>
                    <p className="text-xs font-bold uppercase tracking-widest text-gray-400">
                        Activity Management
                    </p>

                    <h1 className="mt-1 text-3xl font-black text-gray-900">
                        My Tasks
                    </h1>

                    <p className="mt-1 text-sm font-medium text-gray-400">
                        Manage your active lead follow-ups and scheduled meetings.
                    </p>
                </div>

                <button
                    onClick={fetchLeads}
                    aria-label="Refresh tasks"
                    className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl border border-gray-100 bg-white text-gray-400 shadow-sm transition-colors hover:text-primary"
                >
                    <RefreshCw className="h-4 w-4" />
                </button>
            </div>

            {/* Statistics */}
            <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
                <StatCard
                    label="Total Activities"
                    value={stats.total}
                    icon={CheckSquare}
                    color="text-primary"
                    bg="bg-primary/10"
                />

                <StatCard
                    label="Lead Follow-ups"
                    value={stats.leads}
                    icon={FolderKanban}
                    color="text-blue-600"
                    bg="bg-blue-50"
                />

                <StatCard
                    label="Active Meetings"
                    value={stats.meetings}
                    icon={CalendarCheck}
                    color="text-purple-600"
                    bg="bg-purple-50"
                />

                <StatCard
                    label="Overdue Meetings"
                    value={stats.overdue}
                    icon={Clock}
                    color="text-red-600"
                    bg="bg-red-50"
                />
            </div>

            {/* Activity List */}
            <div className="overflow-hidden rounded-3xl border border-gray-100 bg-white shadow-sm">
                <div className="space-y-4 border-b border-gray-100 px-6 py-5">
                    <div className="flex items-center gap-3">
                        <CheckSquare className="h-5 w-5 text-primary" />

                        <div>
                            <h2 className="text-sm font-black text-gray-900">
                                Your Activities
                            </h2>

                            <p className="text-xs font-medium text-gray-400">
                                {filteredActivities.length} activities found
                            </p>
                        </div>
                    </div>

                    <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
                        <div className="flex flex-wrap gap-2">
                            {([
                                ['all', 'All Tasks'],
                                ['lead', 'Follow-ups'],
                                ['meeting', 'Meetings'],
                                ['overdue', 'Overdue'],
                            ] as const).map(([value, label]) => (
                                <button
                                    key={value}
                                    onClick={() => setFilter(value)}
                                    className={`rounded-xl px-4 py-2 text-xs font-bold transition-colors ${
                                        filter === value
                                            ? 'bg-primary text-primary-foreground'
                                            : 'bg-gray-50 text-gray-500 hover:bg-gray-100'
                                    }`}
                                >
                                    {label}
                                </button>
                            ))}
                        </div>

                        <div className="relative w-full xl:w-72">
                            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />

                            <input
                                type="text"
                                value={search}
                                onChange={event =>
                                    setSearch(event.target.value)
                                }
                                placeholder="Search activities..."
                                className="w-full rounded-xl border border-gray-100 bg-gray-50 py-2.5 pl-10 pr-4 text-sm outline-none focus:border-primary"
                            />
                        </div>
                    </div>
                </div>

                {filteredActivities.length === 0 ? (
                    <div className="flex flex-col items-center gap-3 px-6 py-20 text-center">
                        <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-gray-50">
                            <CheckSquare className="h-8 w-8 text-gray-300" />
                        </div>

                        <h3 className="text-sm font-bold text-gray-700">
                            No activities found
                        </h3>

                        <p className="text-xs font-medium text-gray-400">
                            {search || filter !== 'all'
                                ? 'Try changing your search or filters.'
                                : 'Your assigned lead follow-ups and meetings will appear here.'}
                        </p>
                    </div>
                ) : (
                    <div className="divide-y divide-gray-50">
                        {filteredActivities.map(activity => {
                            const isMeeting =
                                activity.type === 'meeting';

                            const Icon = isMeeting
                                ? CalendarCheck
                                : FolderKanban;

                            const safeLink = getSafeLink(
                                activity.link
                            );

                            return (
                                <div
                                    key={activity.id}
                                    className="flex flex-col gap-4 px-6 py-5 transition-colors hover:bg-gray-50/50 md:flex-row md:items-start md:justify-between"
                                >
                                    <div className="flex min-w-0 flex-1 items-start gap-4">
                                        <div className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${
                                            isMeeting
                                                ? 'bg-purple-50 text-purple-600'
                                                : 'bg-blue-50 text-blue-600'
                                        }`}>
                                            <Icon className="h-5 w-5" />
                                        </div>

                                        <div className="min-w-0">
                                            <div className="flex flex-wrap items-center gap-2">
                                                <p className="text-sm font-bold text-gray-900">
                                                    {activity.title}
                                                </p>

                                                {activity.overdue && (
                                                    <span className="rounded-lg bg-red-50 px-2 py-1 text-[10px] font-bold uppercase text-red-600">
                                                        Overdue
                                                    </span>
                                                )}
                                            </div>

                                            <p className="mt-1 text-xs font-medium text-gray-500">
                                                {activity.leadName}
                                                {activity.company
                                                    ? ` · ${activity.company}`
                                                    : ''}
                                            </p>

                                            {activity.date && (
                                                <p className="mt-2 flex items-center gap-1.5 text-xs font-semibold text-gray-500">
                                                    <Clock className="h-3.5 w-3.5" />

                                                    {new Date(
                                                        activity.date
                                                    ).toLocaleString(
                                                        'en-IN',
                                                        {
                                                            day: 'numeric',
                                                            month: 'short',
                                                            year: 'numeric',
                                                            hour: '2-digit',
                                                            minute: '2-digit',
                                                        }
                                                    )}
                                                </p>
                                            )}

                                            {activity.notes && (
                                                <div className="mt-3 rounded-xl border border-gray-100 bg-gray-50 p-3">
                                                    <p className="whitespace-pre-wrap text-xs leading-relaxed text-gray-600">
                                                        {activity.notes}
                                                    </p>
                                                </div>
                                            )}
                                        </div>
                                    </div>

                                    <div className="flex shrink-0 flex-wrap items-center gap-2">
                                        <span className={`rounded-xl px-3 py-1.5 text-[10px] font-black uppercase tracking-wider ${
                                            isMeeting
                                                ? 'bg-purple-50 text-purple-700'
                                                : 'bg-blue-50 text-blue-700'
                                        }`}>
                                            {activity.status}
                                        </span>

                                        {isMeeting && safeLink && (
                                            <a
                                                href={safeLink}
                                                target="_blank"
                                                rel="noopener noreferrer"
                                                className="inline-flex items-center gap-1.5 rounded-xl bg-purple-600 px-3 py-2 text-xs font-bold text-white transition-colors hover:bg-purple-700"
                                            >
                                                Join Meeting
                                                <ExternalLink className="h-3.5 w-3.5" />
                                            </a>
                                        )}

                                        <button
                                            onClick={() =>
                                                router.push('/sales/leads')
                                            }
                                            className="inline-flex items-center gap-1 rounded-xl border border-gray-100 bg-white px-3 py-2 text-xs font-bold text-gray-600 transition-colors hover:text-primary"
                                        >
                                            View Leads
                                            <ChevronRight className="h-3.5 w-3.5" />
                                        </button>
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                )}
            </div>

            <p className="text-center text-xs font-medium text-gray-400">
                Activities are automatically derived from your existing CRM leads and meetings.
            </p>
        </div>
    );
}

function StatCard({
    label,
    value,
    icon: Icon,
    color,
    bg,
}: {
    label: string;
    value: number;
    icon: typeof CheckSquare;
    color: string;
    bg: string;
}) {
    return (
        <div className="flex items-center gap-4 rounded-2xl border border-gray-100 bg-white p-5 shadow-sm transition-shadow hover:shadow-md">
            <div className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${bg}`}>
                <Icon className={`h-5 w-5 ${color}`} />
            </div>

            <div>
                <p className="text-[10px] font-bold uppercase tracking-wider text-gray-400">
                    {label}
                </p>

                <p className="text-2xl font-black text-gray-900">
                    {value}
                </p>
            </div>
        </div>
    );
}