import {redirect} from 'next/navigation';
// The old per-child addresses all lead to the one calendar now.
export default function OldPlanAddress(){redirect('/plan');}
