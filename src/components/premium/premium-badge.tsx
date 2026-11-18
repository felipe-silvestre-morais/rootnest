import {Crown} from 'lucide-react';
// Marks a premium lesson or path, for everyone: free parents see what Premium adds, subscribers what their plan includes.
export function PremiumBadge({size='sm',className=''}:{size?:'sm'|'md';className?:string}){
  return <span className={`premium-badge premium-badge-${size} ${className}`.trim()}><Crown size={size==='sm'?12:15} aria-hidden="true"/>Premium</span>;
}
