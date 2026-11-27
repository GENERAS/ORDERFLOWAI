import {
  BadgePercent,
  BarChart3,
  Boxes,
  CalendarDays,
  CreditCard,
  Images,
  Inbox,
  LayoutDashboard,
  MessageCircleMore,
  Package,
  Settings,
  ShoppingCart,
  Sparkles,
  Store,
  Truck,
  Users,
  UsersRound,
} from 'lucide-react';

export const navigationItems = Object.freeze([
  { label: 'Overview', to: '/overview', icon: LayoutDashboard, module: 'overview' },
  { label: 'AI Assistant', to: '/assistant', icon: Sparkles, module: 'ai_assistant' },
  { label: 'Inbox', to: '/inbox', icon: Inbox, module: 'inbox' },
  { label: 'Channels', to: '/channels', icon: MessageCircleMore, module: 'channels' },
  { label: 'Bookings', to: '/bookings', icon: CalendarDays, module: 'bookings' },
  { label: 'Orders', to: '/orders', icon: ShoppingCart, module: 'orders' },
  { label: 'Wholesale', to: '/wholesale', icon: BadgePercent, module: 'wholesale_pricing' },
  { label: 'Products', to: '/products', icon: Package, module: 'products' },
  { label: 'Image Search', to: '/image-intelligence', icon: Images, module: 'image_search' },
  { label: 'Online Store', to: '/store', icon: Store, module: 'storefront' },
  { label: 'Inventory', to: '/inventory', icon: Boxes, module: 'inventory' },
  { label: 'Distribution', to: '/distribution', icon: Truck, module: 'supplier_orders' },
  { label: 'Customers', to: '/customers', icon: Users, module: 'customers' },
  { label: 'Payments', to: '/payments', icon: CreditCard, module: 'payments' },
  { label: 'Reports', to: '/reports', icon: BarChart3, module: 'reports' },
  { label: 'Team', to: '/team', icon: UsersRound, module: 'team' },
  { label: 'Settings', to: '/settings', icon: Settings, module: 'settings' },
]);

export function findNavigationItem(pathname) {
  if (!pathname) return null;
  return (
    navigationItems.find(
      (item) => pathname === item.to || pathname.startsWith(`${item.to}/`),
    ) ?? null
  );
}
