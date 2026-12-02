'use client';
import Link from 'next/link';
import * as Dropdown from '@radix-ui/react-dropdown-menu';
import { logoutAction } from '@/app/actions';
export function AccountMenu({ name, role }: { name: string; role: string }) {
  return (
    <Dropdown.Root>
      <Dropdown.Trigger className="account-button" aria-label={`Account menu for ${name}`}>
        <span className="avatar" data-cat={role === 'MANAGER' ? 'audio' : 'cameras'}>
          {name
            .split(' ')
            .map((n) => n[0])
            .slice(0, 2)
            .join('')}
        </span>
        <span className="account-name">{name.split(' ')[0]}</span>
      </Dropdown.Trigger>
      <Dropdown.Portal>
        <Dropdown.Content className="menu" align="end" sideOffset={10}>
          <Dropdown.Label className="menu-label">
            {name}
            <small>{role === 'MANAGER' ? 'Lab manager' : 'Borrower'}</small>
          </Dropdown.Label>
          <Dropdown.Item asChild>
            <Link href={role === 'MANAGER' ? '/desk' : '/me'}>
              {role === 'MANAGER' ? 'Today at the desk' : 'My bookings'}
            </Link>
          </Dropdown.Item>
          <Dropdown.Separator className="menu-separator" />
          <form action={logoutAction}>
            <Dropdown.Item asChild onSelect={(event) => event.preventDefault()}>
              <button type="submit">Sign out</button>
            </Dropdown.Item>
          </form>
        </Dropdown.Content>
      </Dropdown.Portal>
    </Dropdown.Root>
  );
}
