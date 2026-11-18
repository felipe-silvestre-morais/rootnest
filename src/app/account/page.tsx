import { requireParent } from "@/server/auth/session";
import { AccountSettings } from "@/components/auth/account-settings";
import { CreatorName } from "@/components/community/creator-name";
import { PlanSection } from "@/components/premium/plan-section";
import { myCreator } from "@/server/creators/service";
import { currentSubscription } from "@/server/subscriptions/service";
import { getPool } from "@/server/db/client";
export const metadata={title:"Your parent account"};
export const dynamic="force-dynamic";
export default async function AccountPage({searchParams}:{searchParams:Promise<Record<string,string|string[]|undefined>>}){
  const parent=await requireParent(),pool=getPool(),params=await searchParams,staff=parent.role==="admin"||parent.role==="moderator";
  const [creator,subscription]=await Promise.all([myCreator(pool,parent.id),staff?null:currentSubscription(pool,parent.id)]);
  return <AccountSettings name={parent.name} email={parent.email} role={parent.role} creator={<CreatorName initial={creator} />}
    plan={<PlanSection subscription={subscription} staff={staff} welcome={params.subscribed==="1"} />} />;
}
