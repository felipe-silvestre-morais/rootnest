import { requireParent } from "@/server/auth/session";
import { AccountSettings } from "@/components/auth/account-settings";
import { CreatorName } from "@/components/community/creator-name";
import { myCreator } from "@/server/creators/service";
import { getPool } from "@/server/db/client";
export const metadata={title:"Your parent account"};
export const dynamic="force-dynamic";
export default async function AccountPage(){const parent=await requireParent();return <AccountSettings name={parent.name} email={parent.email} role={parent.role} creator={<CreatorName initial={await myCreator(getPool(),parent.id)} />} />;}
