import { Global, Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { EventsGateway } from './events.gateway';
import { getRequiredJwtSecret } from '../common/config/security.config';

@Global()
@Module({
  imports: [
    JwtModule.registerAsync({
      useFactory: () => ({
        secret: getRequiredJwtSecret(),
      }),
    }),
  ],
  providers: [EventsGateway],
  exports: [EventsGateway],
})
export class SocketsModule {}
