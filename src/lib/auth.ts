import { User, UserRole } from '@/types';
import { AuthService } from './services/auth.service';
import { UserModel } from './models/user.model';

class AuthSessionFacade {
  public async login(email: string, password: string) {
    return await AuthService.login(email, password);
  }

  public async registerCitizen(name: string, email: string, password: string) {
    return await AuthService.registerCitizen({ name, email, password });
  }

  public async registerNgo(data: { name: string; email: string; password: string; organizationName: string; registrationNumber?: string }) {
    return await AuthService.registerNgo(data);
  }

  public async registerVendor(data: { name: string; email: string; password: string; companyName: string; businessType: string; description: string; contactPhone?: string; website?: string; locationLat: number; locationLng: number; address: string; serviceRadius?: number }) {
    return await AuthService.registerVendor(data);
  }

  public async createAdminUser(creatorRole: UserRole, data: { name: string; email: string; password: string; role?: UserRole }) {
    return await AuthService.createAdminUser(creatorRole, data);
  }

  public async getUsers(): Promise<User[]> {
    return await UserModel.getAll();
  }
}

export const authSession = new AuthSessionFacade();
