import { PartialType } from '@nestjs/mapped-types';
import { CreateClientDto } from './create-client.dto';

// PATCH：所有字段都变为可选，校验规则沿用 CreateClientDto
export class UpdateClientDto extends PartialType(CreateClientDto) {}
